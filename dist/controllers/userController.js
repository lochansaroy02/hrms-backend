var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { canAccessUser } from '../middlewares/authMiddleware.js';
import prisma from '../utils/prisma.js';
import { omitPassword } from '../utils/selects.js';
// Employee fields an admin may set. Anything else in the request body
// (password, adminId, id, relations...) is ignored.
const REQUIRED_FIELDS = [
    "employeeId", "name", "pranNo", "hrmsId", "father", "dob", "designation",
    "division", "postingLocation", "gradePay", "group", "railwayZone",
    "dateOfIssueLater", "contact", "address", "nationality", "maritalStatus",
    "height", "weight", "religion", "community", "bloodGroup", "identification",
    "madicalStatus", "aadharNumber",
];
const OPTIONAL_FIELDS = [
    "railwayUnit", "department", "ipasEmployeeId", "billUnit",
    "accountNo", "bankName", "ifsc", "cif", "bankAddress", "photoUrl",
];
const EDITABLE_FIELDS = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS];
const pickFields = (body, fields) => {
    const data = {};
    for (const field of fields) {
        const value = body[field];
        if (value !== undefined && value !== null)
            data[field] = String(value);
    }
    return data;
};
const toFamilyMember = (member) => {
    var _a, _b, _c, _d, _e;
    return ({
        name: String((_a = member.name) !== null && _a !== void 0 ? _a : ""),
        aadhaar: String((_b = member.aadhaar) !== null && _b !== void 0 ? _b : ""),
        relation: String((_c = member.relation) !== null && _c !== void 0 ? _c : ""),
        dob: String((_d = member.dob) !== null && _d !== void 0 ? _d : ""),
        age: parseInt(String(member.age), 10) || 0,
        dependecy: String((_e = member.dependecy) !== null && _e !== void 0 ? _e : ""),
        isNominee: Boolean(member.isNominee),
    });
};
/** Admin creates an employee. POST /user/create-user/:adminId and /auth/signup/:adminId */
export const createUser = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        // requireSameAdmin guarantees this matches the token.
        const adminId = req.auth.id;
        const body = ((_a = req.body) !== null && _a !== void 0 ? _a : {});
        const missing = REQUIRED_FIELDS.filter((f) => body[f] === undefined || body[f] === null || body[f] === "");
        if (missing.length > 0) {
            return res.status(400).json({ message: `Missing required fields: ${missing.join(", ")}` });
        }
        const { password, familyMembers } = body;
        if (typeof password !== "string" || password.length < 8) {
            return res.status(400).json({ message: 'Password must be at least 8 characters long.' });
        }
        const data = pickFields(body, EDITABLE_FIELDS);
        const isExisted = yield prisma.user.findUnique({ where: { employeeId: data.employeeId } });
        if (isExisted) {
            return res.status(409).json({ message: 'A user with this employee ID already exists.' });
        }
        const members = Array.isArray(familyMembers) ? familyMembers : [];
        const newUser = yield prisma.user.create({
            data: Object.assign(Object.assign({}, data), { password: yield bcrypt.hash(password, 10), adminId, familyMembers: members.length > 0
                    ? { create: members.map(toFamilyMember) }
                    : undefined }),
            include: { familyMembers: true },
            omit: omitPassword,
        });
        return res.status(201).json({
            success: true,
            message: 'User created successfully',
            data: newUser
        });
    }
    catch (error) {
        console.error("Error creating user:", error);
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            return res.status(409).json({ message: 'A user with this unique identifier already exists.' });
        }
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** GET /user/get-user/:id (access checked by requireUserAccess) */
export const getUserById = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = req.params.id;
    try {
        const user = yield prisma.user.findUnique({ where: { id }, omit: omitPassword });
        if (!user) {
            return res.status(404).json({ message: 'User not found.' });
        }
        return res.status(200).json({
            success: true,
            data: user,
            photoUrl: user.photoUrl
        });
    }
    catch (error) {
        console.error(`Error fetching user with ID ${id}:`, error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** GET /user/by-employee/:employeeId */
export const getUserByEmployeeId = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const employeeId = req.params.employeeId;
    try {
        const user = yield prisma.user.findUnique({ where: { employeeId }, omit: omitPassword });
        if (!user || !canAccessUser(req.auth, user)) {
            return res.status(404).json({ success: false, message: "User not found." });
        }
        return res.status(200).json({
            success: true,
            data: user,
            photoUrl: user.photoUrl,
        });
    }
    catch (error) {
        console.error(`Error fetching user with employee ID ${employeeId}:`, error);
        return res.status(500).json({ success: false, message: "Internal Server Error" });
    }
});
/** GET /user/get-family/:id (access checked by requireUserAccess) */
export const getFamily = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = req.params.id;
    try {
        const members = yield prisma.familyMember.findMany({ where: { userId: id } });
        return res.status(200).json({ success: true, data: members });
    }
    catch (error) {
        console.error(`Error fetching family for user ${id}:`, error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** GET /user/get-nominee/:id (access checked by requireUserAccess) */
export const getNominee = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = req.params.id;
    try {
        const nominees = yield prisma.familyMember.findMany({ where: { userId: id, isNominee: true } });
        return res.status(200).json({ success: true, data: nominees });
    }
    catch (error) {
        console.error(`Error fetching nominees for user ${id}:`, error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** GET /user/get-bank/:id (access checked by requireUserAccess) */
export const getBankDetails = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = req.params.id;
    try {
        const bankDetails = yield prisma.user.findUnique({
            where: { id },
            select: {
                bankAddress: true,
                bankName: true,
                ifsc: true,
                cif: true,
                accountNo: true
            }
        });
        if (!bankDetails) {
            return res.status(404).json({ message: 'User not found.' });
        }
        return res.status(200).json({ success: true, data: bankDetails });
    }
    catch (error) {
        console.error(`Error fetching bank details for user ${id}:`, error);
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
/**
 * Admin updates an employee's details. PUT /user/:id
 * (access checked by requireUserAccess + requireAdmin).
 * Optional `familyMembers` replaces the full family list.
 */
export const updateUser = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const id = req.params.id;
    const body = ((_a = req.body) !== null && _a !== void 0 ? _a : {});
    const data = pickFields(body, EDITABLE_FIELDS);
    // When familyMembers is sent, it replaces the whole list.
    const members = Array.isArray(body.familyMembers)
        ? body.familyMembers.map(toFamilyMember)
        : undefined;
    if (Object.keys(data).length === 0 && !members) {
        return res.status(400).json({ message: 'No editable fields provided.' });
    }
    const blanked = REQUIRED_FIELDS.filter((f) => f in data && data[f].trim() === "");
    if (blanked.length > 0) {
        return res.status(400).json({ message: `These fields can't be empty: ${blanked.join(", ")}` });
    }
    try {
        const updatedUser = yield prisma.user.update({
            where: { id },
            data: Object.assign(Object.assign({}, data), (members && { familyMembers: { deleteMany: {}, create: members } })),
            include: { familyMembers: true },
            omit: omitPassword,
        });
        return res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: updatedUser
        });
    }
    catch (error) {
        console.error(`Error updating user with ID ${id}:`, error);
        if (error instanceof Prisma.PrismaClientKnownRequestError) {
            if (error.code === 'P2025')
                return res.status(404).json({ message: 'User not found.' });
            if (error.code === 'P2002')
                return res.status(409).json({ message: 'Another user already has this employee ID.' });
        }
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** Admin sets a new password for one of their employees. PATCH /user/:employeeId/reset-password */
export const resetPassword = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const employeeId = req.params.employeeId;
        const { password } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
        if (!password || typeof password !== 'string') {
            return res.status(400).json({ success: false, message: 'Password is required' });
        }
        if (password.length < 8) {
            return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
        }
        const user = yield prisma.user.findUnique({
            where: { employeeId },
            select: { id: true, adminId: true },
        });
        if (!user || !canAccessUser(req.auth, user)) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        yield prisma.user.update({
            where: { id: user.id },
            data: { password: yield bcrypt.hash(password, 10) },
        });
        return res.status(200).json({ success: true, message: 'Password reset successfully' });
    }
    catch (error) {
        console.error('Error resetting password:', error);
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }
});
/** Admin deletes an employee and their family members and photos. DELETE /user/:id */
export const deleteUser = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const id = req.params.id;
    try {
        // Child rows have no ON DELETE CASCADE, so remove them first.
        const [, , deletedUser] = yield prisma.$transaction([
            prisma.familyMember.deleteMany({ where: { userId: id } }),
            prisma.photos.deleteMany({ where: { userId: id } }),
            prisma.user.delete({ where: { id }, select: { employeeId: true } }),
        ]);
        return res.status(200).json({
            success: true,
            message: `User with employee ID ${deletedUser.employeeId} deleted successfully.`
        });
    }
    catch (error) {
        console.error(`Error deleting user with ID ${id}:`, error);
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
            return res.status(404).json({ message: 'User not found.' });
        }
        return res.status(500).json({ message: 'Internal Server Error' });
    }
});
//# sourceMappingURL=userController.js.map