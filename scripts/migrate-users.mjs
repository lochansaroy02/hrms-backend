// One-off migration: copy all users (plus their family members and photos)
// from a SOURCE database into a DEST database, re-pointing every copied user
// to a single admin that already exists in DEST.
//
// Decisions baked in:
//   - Passwords: the existing bcrypt hash is copied as-is (users keep their
//     current password; nothing is re-hashed).
//   - Conflicts: if a user's employeeId already exists in DEST, it is SKIPPED
//     (the existing DEST row is left untouched).
//   - Scope: each user's familyMember and Photos rows are copied too.
//
// All writes happen in ONE transaction, so a failure rolls everything back.
//
// Run it where BOTH databases are reachable — normally on the VPS, where DEST
// is localhost and SOURCE (Neon) is reachable over the internet.
//
//   cd backend
//   SRC_DATABASE_URL="<DB1 / Neon url>" \
//   DEST_DATABASE_URL="<VPS postgres url>" \
//   TARGET_ADMIN_EMAIL="admin@example.com" \
//   node scripts/migrate-users.mjs
//
// Add --dry-run to report what WOULD happen without writing anything.

import { PrismaClient } from "@prisma/client";

const SRC = process.env.SRC_DATABASE_URL;
const DEST = process.env.DEST_DATABASE_URL;
const TARGET_ADMIN_EMAIL = process.env.TARGET_ADMIN_EMAIL;
const DRY_RUN = process.argv.includes("--dry-run");

function fail(msg) {
    console.error(`\n❌ ${msg}\n`);
    process.exit(1);
}

if (!SRC) fail("SRC_DATABASE_URL is not set (the DB1 / Neon source URL).");
if (!DEST) fail("DEST_DATABASE_URL is not set (the VPS destination URL).");
if (!TARGET_ADMIN_EMAIL) fail("TARGET_ADMIN_EMAIL is not set (which DEST admin owns the users).");

if (SRC === DEST) fail("Source and destination URLs are identical — refusing to run.");

const src = new PrismaClient({ datasources: { db: { url: SRC } } });
const dest = new PrismaClient({ datasources: { db: { url: DEST } } });

async function main() {
    // 1. Resolve the destination admin.
    const admin = await dest.admin.findFirst({ where: { email: TARGET_ADMIN_EMAIL } });
    if (!admin) {
        const admins = await dest.admin.findMany({ select: { email: true, name: true } });
        console.error(`\n❌ No admin with email "${TARGET_ADMIN_EMAIL}" in the destination DB.`);
        console.error("   Destination admins are:");
        for (const a of admins) console.error(`     - ${a.email}  (${a.name})`);
        process.exit(1);
    }
    console.log(`Destination admin: ${admin.email} (${admin.name}) [${admin.id}]`);

    // 2. Read every user from the source, with children.
    const users = await src.user.findMany({
        include: { familyMembers: true, photos: true },
        orderBy: { name: "asc" },
    });
    console.log(`Source users found: ${users.length}`);

    // 3. Figure out which already exist in DEST (by unique employeeId).
    const destEmpIds = new Set(
        (await dest.user.findMany({ select: { employeeId: true } })).map((u) => u.employeeId)
    );

    const toCopy = [];
    const skipped = [];
    for (const u of users) {
        if (destEmpIds.has(u.employeeId)) skipped.push(u);
        else toCopy.push(u);
    }

    console.log(`\nWill copy : ${toCopy.length}`);
    console.log(`Will skip : ${skipped.length} (employeeId already in destination)`);
    if (skipped.length) {
        for (const u of skipped) console.log(`   skip  ${u.employeeId}  ${u.name}`);
    }
    if (toCopy.length) {
        console.log("\nTo copy:");
        for (const u of toCopy) {
            console.log(
                `   copy  ${u.employeeId}  ${u.name}` +
                `  (family: ${u.familyMembers.length}, photos: ${u.photos.length}` +
                `, password: ${u.password ? "kept" : "none"})`
            );
        }
    }

    if (DRY_RUN) {
        console.log("\n--dry-run: no changes written.");
        return;
    }
    if (!toCopy.length) {
        console.log("\nNothing to copy. Done.");
        return;
    }

    // 4. Insert, all-or-nothing. Keep the original user id, the password hash,
    //    and the children; re-point adminId to the chosen DEST admin.
    let created = 0;
    await dest.$transaction(async (tx) => {
        for (const u of toCopy) {
            const { adminId, familyMembers, photos, ...userScalars } = u;

            await tx.user.create({
                data: {
                    ...userScalars, // includes id, employeeId, password hash, all fields
                    admin: { connect: { id: admin.id } },
                    familyMembers: {
                        create: familyMembers.map(({ id, userId, ...fm }) => fm),
                    },
                    photos: {
                        create: photos.map(({ id, userId, ...p }) => p),
                    },
                },
            });
            created += 1;
        }
    }, { timeout: 120_000 });

    console.log(`\n✅ Copied ${created} user(s) under ${admin.email}. Skipped ${skipped.length}.`);
}

main()
    .catch((e) => {
        console.error("\n❌ Migration failed, nothing was committed:\n", e);
        process.exit(1);
    })
    .finally(async () => {
        await src.$disconnect();
        await dest.$disconnect();
    });
