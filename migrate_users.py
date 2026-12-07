#!/usr/bin/env python3
"""
One-off migration: copy all users (plus their family members and photos)
from a SOURCE database into a DEST database, re-pointing every copied user
to a single admin that already exists in DEST.

Behaviour (fixed):
  - Passwords: the existing bcrypt hash is copied as-is. Users keep their
    current password; nothing is re-hashed.
  - Conflicts: if a user's employeeId already exists in DEST, that user is
    SKIPPED (the existing DEST row is left untouched).
  - Scope: each copied user's familyMember and Photos rows are copied too.
  - Schema drift: only columns present in BOTH databases are copied. Columns
    that exist in the source but not the destination are skipped (reported).
  - All writes happen in ONE transaction, so any failure rolls everything back.

Run it where BOTH databases are reachable (normally on the VPS: DEST is the
local Postgres, SOURCE is Neon over the internet).

  # one-time: install the Postgres driver
  pip install psycopg2-binary

  # preview only, writes nothing:
  python3 migrate_users.py --dry-run

  # actually migrate:
  python3 migrate_users.py

Edit the three variables just below before running.
"""

import sys

import psycopg2

# ---------------------------------------------------------------------------
# EDIT THESE
# ---------------------------------------------------------------------------
# SOURCE = the database to copy FROM (e.g. the Neon "source" in db.env).
source_url = "postgresql://neondb_owner:npg_az5Ou1eysIfm@ep-frosty-smoke-ahbzwelc-pooler.c-3.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"

# DEST = the database to copy INTO. On the VPS this is the local Postgres that
# the backend uses. Replace user/password/host/dbname with the VPS values.
dest_url = "postgresql://hrms_admin:hrms82400@200.97.177.111:5432/hrms_db"

# Every copied user is placed under this admin, which must already exist in DEST.
target_admin_email = "admin@gmail.com"
# ---------------------------------------------------------------------------

DRY_RUN = "--dry-run" in sys.argv


def qident(name: str) -> str:
    """Quote a SQL identifier (table/column name)."""
    return '"' + name.replace('"', '""') + '"'


def fail(msg: str) -> None:
    print(f"\n[ERROR] {msg}\n", file=sys.stderr)
    sys.exit(1)


def table_columns(cur, table: str) -> list:
    """Return a table's column names, in table order."""
    cur.execute(f"SELECT * FROM {qident(table)} LIMIT 0")
    return [d[0] for d in cur.description]


def copy_children(scur, dcur, table: str, dest_cols: list, user_id: str) -> int:
    """Copy a user's child rows (familyMember / Photos), common columns only."""
    scur.execute(f'SELECT * FROM {qident(table)} WHERE "userId" = %s', (user_id,))
    rows = scur.fetchall()
    if not rows:
        return 0
    src_cols = [d[0] for d in scur.description]
    common = [c for c in src_cols if c in dest_cols]
    idx = [src_cols.index(c) for c in common]
    col_sql = ", ".join(qident(c) for c in common)
    placeholders = ", ".join(["%s"] * len(common))
    insert = f"INSERT INTO {qident(table)} ({col_sql}) VALUES ({placeholders})"
    for row in rows:
        dcur.execute(insert, [row[i] for i in idx])
    return len(rows)


def main() -> None:
    if source_url == dest_url:
        fail("SOURCE and DEST URLs are identical - refusing to run.")

    src = psycopg2.connect(source_url)
    src.autocommit = True  # read-only side
    dest = psycopg2.connect(dest_url)
    dest.autocommit = False  # one transaction for all writes

    try:
        scur = src.cursor()
        dcur = dest.cursor()

        # 1. Resolve the destination admin.
        dcur.execute(
            'SELECT id, name FROM "Admin" WHERE email = %s', (target_admin_email,)
        )
        admin = dcur.fetchone()
        if not admin:
            dcur.execute('SELECT email, name FROM "Admin" ORDER BY email')
            print(f'No admin with email "{target_admin_email}" in the destination DB.')
            print("Destination admins are:")
            for email, name in dcur.fetchall():
                print(f"   - {email}  ({name})")
            sys.exit(1)
        admin_id, admin_name = admin
        print(f"Destination admin: {target_admin_email} ({admin_name}) [{admin_id}]")

        # 2. Which employeeIds already exist in DEST (to skip them).
        dcur.execute('SELECT "employeeId" FROM "User"')
        existing = {r[0] for r in dcur.fetchall()}

        # 3. Read every user from the source.
        scur.execute('SELECT * FROM "User" ORDER BY name')
        ucols = [d[0] for d in scur.description]
        users = scur.fetchall()
        i_emp = ucols.index("employeeId")
        i_id = ucols.index("id")
        i_pw = ucols.index("password") if "password" in ucols else None
        i_name = ucols.index("name")

        # 3b. Work out which columns the two databases have in common, so a
        #     schema difference (e.g. source has an extra "email" column) does
        #     not break the insert.
        dest_user_cols = table_columns(dcur, "User")
        dest_family_cols = table_columns(dcur, "familyMember")
        dest_photos_cols = table_columns(dcur, "Photos")

        common_user_cols = [c for c in ucols if c in dest_user_cols]
        dropped = [c for c in ucols if c not in dest_user_cols]
        for required in ("id", "employeeId", "adminId"):
            if required not in common_user_cols:
                fail(f'Destination "User" is missing the required column "{required}".')
        if dropped:
            print(f"\nNote: source columns not in destination, skipped: {', '.join(dropped)}")

        to_copy = [u for u in users if u[i_emp] not in existing]
        to_skip = [u for u in users if u[i_emp] in existing]

        print(f"\nSource users found: {len(users)}")
        print(f"Will copy : {len(to_copy)}")
        print(f"Will skip : {len(to_skip)} (employeeId already in destination)")
        for u in to_skip:
            print(f"   skip  {u[i_emp]}  {u[i_name]}")
        if to_copy:
            print("\nTo copy:")
            for u in to_copy:
                pw = "kept" if (i_pw is not None and u[i_pw]) else "none"
                print(f"   copy  {u[i_emp]}  {u[i_name]}  (password: {pw})")

        if DRY_RUN:
            print("\n--dry-run: no changes written.")
            return
        if not to_copy:
            print("\nNothing to copy. Done.")
            return

        # 4. Insert users + children, repointing adminId. All-or-nothing.
        u_idx = [ucols.index(c) for c in common_user_cols]
        admin_pos = common_user_cols.index("adminId")
        col_sql = ", ".join(qident(c) for c in common_user_cols)
        placeholders = ", ".join(["%s"] * len(common_user_cols))
        insert_user = f'INSERT INTO "User" ({col_sql}) VALUES ({placeholders})'

        copied_users = copied_family = copied_photos = 0
        for u in to_copy:
            values = [u[i] for i in u_idx]
            values[admin_pos] = admin_id  # re-point to the DEST admin
            dcur.execute(insert_user, values)
            user_id = u[i_id]
            copied_family += copy_children(scur, dcur, "familyMember", dest_family_cols, user_id)
            copied_photos += copy_children(scur, dcur, "Photos", dest_photos_cols, user_id)
            copied_users += 1

        dest.commit()
        print(
            f"\n[OK] Copied {copied_users} user(s) "
            f"({copied_family} family, {copied_photos} photos) "
            f"under {target_admin_email}. Skipped {len(to_skip)}."
        )
    except Exception as exc:  # noqa: BLE001
        dest.rollback()
        fail(f"Migration failed, nothing was committed: {exc}")
    finally:
        src.close()
        dest.close()


if __name__ == "__main__":
    main()
