var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import bcrypt from 'bcryptjs';
import jwt from "jsonwebtoken";
import { JWT_EXPIRES_IN, JWT_SECRET } from '../configs/constant.js';
import prisma from '../utils/prisma.js';
/** Employee login with HRMS ID + password. */
export const login = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { hrmsId, password } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    try {
        if (!hrmsId || !password) {
            return res.status(400).json({ message: 'HRMS ID and password are required.' });
        }
        const user = yield prisma.user.findFirst({ where: { hrmsId } });
        // Same message for unknown user, no password set, and wrong password.
        if (!user || !user.password || !(yield bcrypt.compare(password, user.password))) {
            return res.status(401).json({ message: 'Invalid HRMS ID or password.' });
        }
        const tokenPayload = {
            id: user.id,
            role: "user",
            employeeId: user.employeeId,
            name: user.name,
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
        console.error("User login error:", error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});
/** Logged-in employee changes their own password. */
export const changePassword = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const { oldPassword, newPassword } = (_a = req.body) !== null && _a !== void 0 ? _a : {};
    try {
        if (((_b = req.auth) === null || _b === void 0 ? void 0 : _b.role) !== "user") {
            return res.status(403).json({ message: 'Only employees can change their password here.' });
        }
        if (!oldPassword || !newPassword) {
            return res.status(400).json({ message: 'Old password and new password are required.' });
        }
        if (typeof newPassword !== "string" || newPassword.length < 8) {
            return res.status(400).json({ message: 'New password must be at least 8 characters long.' });
        }
        // The account comes from the token, never from the request body.
        const user = yield prisma.user.findUnique({ where: { id: req.auth.id } });
        if (!user || !user.password || !(yield bcrypt.compare(oldPassword, user.password))) {
            return res.status(401).json({ message: 'Incorrect old password.' });
        }
        const hashedPassword = yield bcrypt.hash(newPassword, 10);
        yield prisma.user.update({
            where: { id: user.id },
            data: { password: hashedPassword },
        });
        return res.status(200).json({
            success: true,
            message: "Password changed successfully.",
        });
    }
    catch (error) {
        console.error("Change Password Error:", error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
});
//# sourceMappingURL=authController.js.map