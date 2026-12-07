var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import bcrypt from 'bcrypt';
import { timingSafeEqual } from "crypto";
import jwt from "jsonwebtoken";
import { JWT_EXPIRES_IN, JWT_SECRET } from '../configs/constant.js';
import prisma from '../utils/prisma.js';
import { omitPassword } from '../utils/selects.js';
const adminPublicSelect = {
    id: true,
    name: true,
    email: true,
    createdAt: true,
    updatedAt: true,
};
/**
 * Creates an admin. The very first admin can be created without a token
 * (bootstrap); after that, only an existing admin can create another.
 * Route-level auth for the non-bootstrap case is handled here because
 * whether a token is needed depends on the database state.
 */
export const createAdmin = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    try {
        const { name, email, password } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
        if (!name || !email || !password) {
            return res.status(400).json({ success: false, message: "Name, email and password are required." });
        }
        if (typeof password !== "string" || password.length < 8) {
            return res.status(400).json({ success: false, message: "Password must be at least 8 characters long." });
        }
        const adminCount = yield prisma.admin.count();
        if (adminCount > 0 && ((_b = req.auth) === null || _b === void 0 ? void 0 : _b.role) !== "admin") {
            return res.status(403).json({ success: false, message: "Admin access required." });
        }
        const isExisting = yield prisma.admin.findFirst({ where: { email } });
        if (isExisting) {
            return res.status(409).json({ success: false, message: "An admin with this email already exists." });
        }
        const hashedPassword = yield bcrypt.hash(password, 10);
        const admin = yield prisma.admin.create({
            data: { name, email, password: hashedPassword },
            select: adminPublicSelect,
        });
        return res.status(201).json({
            success: true,
            message: "Admin created",
            data: admin
        });
    }
    catch (error) {
        console.error("Create admin error:", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
});
/**
 * Gate for the hidden admin login page (/admin/code). The caller sends the
 * ADMIN_ACCESS_CODE value; on a match we issue a short-lived "admin-gate"
 * token that requireAdminGate then demands on POST /admin/login. When the
 * variable is unset the gate is off and this route reports 404.
 */
export const verifyAdminCode = (req, res) => {
    var _a;
    const accessCode = process.env.ADMIN_ACCESS_CODE;
    if (!accessCode) {
        return res.status(404).json({ success: false, message: "Not found." });
    }
    const given = (_a = req.body) === null || _a === void 0 ? void 0 : _a.code;
    if (typeof given !== "string" || !secretMatches(given, accessCode)) {
        return res.status(403).json({ success: false, message: "Invalid access code." });
    }
    const gateToken = jwt.sign({ scope: "admin-gate" }, JWT_SECRET, { expiresIn: "30m" });
    return res.status(200).json({ success: true, gateToken });
};
export const login = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { email, password } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    try {
        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required.' });
        }
        const admin = yield prisma.admin.findFirst({ where: { email } });
        // Same message for unknown email and wrong password.
        if (!admin || !(yield bcrypt.compare(password, admin.password))) {
            return res.status(401).json({ message: 'Invalid email or password.' });
        }
        const tokenPayload = {
            id: admin.id,
            role: "admin",
            name: admin.name,
            email: admin.email,
        };
        const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
        return res.status(200).json({
            success: true,
            tokenPayload,
            message: "Login successful",
            token,
        });
    }
    catch (error) {
        console.error("Admin login error:", error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});
export const getUsers = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    // requireSameAdmin guarantees this matches the token.
    const adminId = req.auth.id;
    try {
        const users = yield prisma.user.findMany({
            where: { adminId },
            omit: omitPassword,
        });
        return res.status(200).json({
            success: true,
            message: "user Data",
            data: users
        });
    }
    catch (error) {
        console.error("Get users error:", error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** Compares two strings in constant time, so the secret can't be guessed by timing. */
const secretMatches = (given, expected) => {
    const a = Buffer.from(given);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
};
/**
 * Resets an admin's password for when it's been forgotten. There's no admin
 * token to check, so the caller must send the ADMIN_RESET_SECRET env value in
 * the X-Reset-Secret header. The route is off when that variable is unset.
 * The new password is stored as a bcrypt hash.
 */
export const resetAdminPassword = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const resetSecret = process.env.ADMIN_RESET_SECRET;
    if (!resetSecret) {
        return res.status(404).json({ success: false, message: "Not found." });
    }
    const given = req.header("x-reset-secret");
    if (!given || !secretMatches(given, resetSecret)) {
        return res.status(403).json({ success: false, message: "Invalid reset secret." });
    }
    const { email, newPassword } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    if (!email || !newPassword) {
        return res.status(400).json({ success: false, message: "Email and newPassword are required." });
    }
    if (typeof newPassword !== "string" || newPassword.length < 8) {
        return res.status(400).json({ success: false, message: "Password must be at least 8 characters long." });
    }
    try {
        const admin = yield prisma.admin.findFirst({ where: { email } });
        if (!admin) {
            return res.status(404).json({ success: false, message: "No admin with this email." });
        }
        const hashedPassword = yield bcrypt.hash(newPassword, 10);
        yield prisma.admin.update({
            where: { id: admin.id },
            data: { password: hashedPassword },
        });
        return res.status(200).json({ success: true, message: "Admin password reset." });
    }
    catch (error) {
        console.error("Reset admin password error:", error);
        res.status(500).json({ success: false, message: "Internal Server Error" });
    }
});
//# sourceMappingURL=adminController.js.map