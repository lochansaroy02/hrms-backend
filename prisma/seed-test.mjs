// Creates (or resets) a test admin and a test employee for LOCAL development.
//
//   npm run seed:test
//
// Safe to re-run: existing test accounts get their passwords reset to the
// values below. Refuses to run against a non-local database.
//
// TEST CREDENTIALS — local development only, never use in production:
//
//   Admin (dashboard login at the frontend):
//     email:    admin@hrms.test
//     password: Admin@Test123
//
//   Employee (POST /auth/login):
//     hrmsId:   HRMSTEST001
//     password: User@Test123

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const TEST_ADMIN = {
    name: "Test Admin",
    email: "admin@hrms.test",
    password: "Admin@Test123",
};

const TEST_USER = {
    employeeId: "EMPTEST001",
    hrmsId: "HRMSTEST001",
    password: "User@Test123",
};

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
}
const host = new URL(dbUrl).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    console.error(`Refusing to seed test accounts into non-local database host "${host}".`);
    process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
    // Admin.email isn't unique in the schema, so look it up first.
    const adminPassword = await bcrypt.hash(TEST_ADMIN.password, 10);
    let admin = await prisma.admin.findFirst({ where: { email: TEST_ADMIN.email } });
    admin = admin
        ? await prisma.admin.update({ where: { id: admin.id }, data: { password: adminPassword } })
        : await prisma.admin.create({
            data: { name: TEST_ADMIN.name, email: TEST_ADMIN.email, password: adminPassword },
        });

    const userPassword = await bcrypt.hash(TEST_USER.password, 10);
    const user = await prisma.user.upsert({
        where: { employeeId: TEST_USER.employeeId },
        update: { password: userPassword, hrmsId: TEST_USER.hrmsId, adminId: admin.id },
        create: {
            employeeId: TEST_USER.employeeId,
            hrmsId: TEST_USER.hrmsId,
            password: userPassword,
            adminId: admin.id,
            name: "Test Employee",
            pranNo: "PRANTEST001",
            father: "Test Father",
            dob: "1990-01-01",
            designation: "Clerk",
            division: "Test Division",
            postingLocation: "Test Station",
            gradePay: "2400",
            group: "C",
            railwayZone: "Test Zone",
            dateOfIssueLater: "2024-01-01",
            contact: "9000000000",
            address: "Test Address",
            nationality: "Indian",
            maritalStatus: "Single",
            height: "170",
            weight: "70",
            religion: "Test",
            community: "Test",
            bloodGroup: "O+",
            identification: "Test mark",
            madicalStatus: "Fit",
            aadharNumber: "000000000000",
            familyMembers: {
                create: [{
                    name: "Test Nominee",
                    aadhaar: "000000000001",
                    relation: "Mother",
                    dob: "1965-01-01",
                    age: 61,
                    dependecy: "Yes",
                    isNominee: true,
                }],
            },
        },
    });

    console.log(`Test admin ready:    ${admin.email} (id ${admin.id})`);
    console.log(`Test employee ready: ${user.hrmsId} (employeeId ${user.employeeId}, id ${user.id})`);
    console.log("Passwords are in prisma/seed-test.mjs.");
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
