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

import os
import sys

import psycopg2

# ---------------------------------------------------------------------------
# EDIT THESE
# ---------------------------------------------------------------------------
# SOURCE = the database to copy FROM (e.g. the Neon "source" in db.env).
SOURCE_DB_URL = "postgresql://neondb_owner:PASSWORD@ep-frosty-smoke-ahbzwelc-pooler.c-3.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"

# DEST = the database to copy INTO. On the VPS this is the local Postgres that
# the backend uses. Replace user/password/host/dbname with the VPS values.
DEST_DB_URL = "postgresql://hrms_admin:hrms82400@200.97.177.111:5432/hrms_db"

# Every copied user is placed under this admin, which must already exist in DEST.
TARGET_ADMIN_EMAIL = "admin@gmail.com"
# ---------------------------------------------------------------------------

# Environment variables override the values above, if set.
SOURCE_DB_URL = os.getenv("SOURCE_DB_URL", SOURCE_DB_URL)
DEST_DB_URL = os.getenv("DEST_DB_URL", DEST_DB_URL)
TARGET_ADMIN_EMAIL = os.getenv("TARGET_ADMIN_EMAIL", TARGET_ADMIN_EMAIL)

DRY_RUN = "--dry-run" in sys.argv


def qident(name: str) -> str:
    """Quote a SQL identifier (table/column name)."""
    return '"' + name.replace('"', '""') + '"'


def fail(msg: str) -> None:
    print(f"\n[ERROR] {msg}\n", file=sys.stderr)
    sys.exit(1)


def copy_children(scur, dcur, table: str, user_id: str) -> int:
    """Copy all rows of a child table (familyMember / Photos) for one user."""
    scur.execute(f'SELECT * FROM {qident(table)} WHERE "userId" = %s', (user_id,))
    rows = scur.fetchall()
    if not rows:
        return 0
    cols = [d[0] for d in scur.description]
    col_sql = ", ".join(qident(c) for c in cols)
    placeholders = ", ".join(["%s"] * len(cols))
    insert = f"INSERT INTO {qident(table)} ({col_sql}) VALUES ({placeholders})"
    for row in rows:
        dcur.execute(insert, list(row))
    return len(rows)


def main() -> None:
    if "PASSWORD@" in SOURCE_DB_URL or SOURCE_DB_URL.strip() == "":
        fail("SOURCE_DB_URL still has a placeholder. Edit it (or set the env var).")
    if "USER:PASSWORD@" in DEST_DB_URL or DEST_DB_URL.strip() == "":
        fail("DEST_DB_URL still has a placeholder. Edit it (or set the env var).")
    if SOURCE_DB_URL == DEST_DB_URL:
        fail("SOURCE and DEST URLs are identical - refusing to run.")

    src = psycopg2.connect(SOURCE_DB_URL)
    src.autocommit = True  # read-only side
    dest = psycopg2.connect(DEST_DB_URL)
    dest.autocommit = False  # one transaction for all writes

    try:
        scur = src.cursor()
        dcur = dest.cursor()

        # 1. Resolve the destination admin.
        dcur.execute(
            'SELECT id, name FROM "Admin" WHERE email = %s', (TARGET_ADMIN_EMAIL,)
        )
        admin = dcur.fetchone()
        if not admin:
            dcur.execute('SELECT email, name FROM "Admin" ORDER BY email')
            print(f'No admin with email "{TARGET_ADMIN_EMAIL}" in the destination DB.')
            print("Destination admins are:")
            for email, name in dcur.fetchall():
                print(f"   - {email}  ({name})")
            sys.exit(1)
        admin_id, admin_name = admin
        print(f"Destination admin: {TARGET_ADMIN_EMAIL} ({admin_name}) [{admin_id}]")

        # 2. Which employeeIds already exist in DEST (to skip them).
        dcur.execute('SELECT "employeeId" FROM "User"')
        existing = {r[0] for r in dcur.fetchall()}

        # 3. Read every user from the source.
        scur.execute('SELECT * FROM "User" ORDER BY name')
        ucols = [d[0] for d in scur.description]
        users = scur.fetchall()
        i_emp = ucols.index("employeeId")
        i_id = ucols.index("id")
        i_admin = ucols.index("adminId")
        i_pw = ucols.index("password") if "password" in ucols else None
        i_name = ucols.index("name")

        to_copy = [u for u in users if u[i_emp] not in existing]
        to_skip = [u for u in users if u[i_emp] in existing]

        print(f"Source users found: {len(users)}")
        print(f"\nWill copy : {len(to_copy)}")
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
        col_sql = ", ".join(qident(c) for c in ucols)
        placeholders = ", ".join(["%s"] * len(ucols))
        insert_user = f'INSERT INTO "User" ({col_sql}) VALUES ({placeholders})'

        copied_users = copied_family = copied_photos = 0
        for u in to_copy:
            values = list(u)
            values[i_admin] = admin_id  # re-point to the DEST admin
            dcur.execute(insert_user, values)
            user_id = u[i_id]
            copied_family += copy_children(scur, dcur, "familyMember", user_id)
            copied_photos += copy_children(scur, dcur, "Photos", user_id)
            copied_users += 1

        dest.commit()
        print(
            f"\n[OK] Copied {copied_users} user(s) "
            f"({copied_family} family, {copied_photos} photos) "
            f"under {TARGET_ADMIN_EMAIL}. Skipped {len(to_skip)}."
        )
    except Exception as exc:  # noqa: BLE001
        dest.rollback()
        fail(f"Migration failed, nothing was committed: {exc}")
    finally:
        src.close()
        dest.close()


if __name__ == "__main__":
    main()
