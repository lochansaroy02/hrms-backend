// Import users (with family members) from a JSON file into the DB in DATABASE_URL.
//
//   node scripts/import-users-json.mjs [file.json] [--dry-run]
//
// - Plaintext passwords are bcrypt-hashed (login uses bcrypt.compare).
// - Users whose employeeId or id already exists are skipped.
// - Fields not in the Prisma User model (e.g. `email`) are dropped.
// - String values are trimmed.
// - All inserts run in one transaction.

import { PrismaClient, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import fs from "fs";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const file = args.find((a) => !a.startsWith("--")) ?? "merged_users.json";

const prisma = new PrismaClient();
const userFields = new Set(Prisma.dmmf.datamodel.models.find((m) => m.name === "User").fields.map((f) => f.name));
const trim = (v) => (typeof v === "string" ? v.trim() : v);

async function main() {
    const users = JSON.parse(fs.readFileSync(file, "utf8"));
    const existing = await prisma.user.findMany({
        where: { OR: [{ employeeId: { in: users.map((u) => u.employeeId) } }, { id: { in: users.map((u) => u.id) } }] },
        select: { id: true, employeeId: true },
    });
    const taken = new Set(existing.flatMap((u) => [u.id, u.employeeId]));
    const adminIds = new Set((await prisma.admin.findMany({ select: { id: true } })).map((a) => a.id));

    const toInsert = [];
    for (const u of users) {
        if (taken.has(u.id) || taken.has(u.employeeId)) { console.log(`skip   ${u.employeeId}  ${u.name} (already exists)`); continue; }
        if (!adminIds.has(u.adminId)) throw new Error(`${u.employeeId}: adminId ${u.adminId} not found in DB`);
        toInsert.push(u);
        console.log(`insert ${u.employeeId}  ${u.name}  (family: ${u.familyMembers?.length ?? 0})`);
    }
    if (DRY_RUN) return console.log(`\n--dry-run: would insert ${toInsert.length}, nothing written.`);

    const prepared = await Promise.all(toInsert.map(async (u) => {
        const { familyMembers = [], photos, adminId, ...rest } = u;
        const data = {};
        for (const [k, v] of Object.entries(rest)) if (userFields.has(k)) data[k] = trim(v);
        if (data.password) data.password = await bcrypt.hash(String(data.password), 10);
        data.admin = { connect: { id: adminId } };
        data.familyMembers = {
            create: familyMembers.map(({ id, userId, ...fm }) =>
                Object.fromEntries(Object.entries(fm).map(([k, v]) => [k, trim(v)]))),
        };
        return data;
    }));

    await prisma.$transaction(async (tx) => {
        for (const data of prepared) await tx.user.create({ data });
    }, { timeout: 120_000 });
    console.log(`\nInserted ${prepared.length} user(s).`);
}

main()
    .catch((e) => { console.error("\nImport failed, nothing committed:\n", e); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
