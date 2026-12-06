import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import jwt from "jsonwebtoken";
import { JWT_EXPIRES_IN, JWT_SECRET } from '../configs/constant.js';
import { AuthPayload } from '../middlewares/authMiddleware.js';
import prisma from '../utils/prisma.js';

/** Employee login with HRMS ID + password. */
export const login = async (req: Request, res: Response) => {
    const { hrmsId, password } = req.body ?? {};
    try {
        if (!hrmsId || !password) {
            return res.status(400).json({ message: 'HRMS ID and password are required.' });
        }

        const user = await prisma.user.findFirst({ where: { hrmsId } });

        // Same message for unknown user, no password set, and wrong password.
        if (!user || !user.password || !(await bcrypt.compare(password, user.password))) {
            return res.status(401).json({ message: 'Invalid HRMS ID or password.' });
        }

        const tokenPayload: AuthPayload = {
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
    } catch (error) {
        console.error("User login error:", error);
        res.status(500).json({ message: 'Internal Server Error' })
    }
}

/** Logged-in employee changes their own password. */
export const changePassword = async (req: Request, res: Response) => {
    const { oldPassword, newPassword } = req.body ?? {};

    try {
        if (req.auth?.role !== "user") {
            return res.status(403).json({ message: 'Only employees can change their password here.' });
        }
        if (!oldPassword || !newPassword) {
            return res.status(400).json({ message: 'Old password and new password are required.' });
        }
        if (typeof newPassword !== "string" || newPassword.length < 8) {
            return res.status(400).json({ message: 'New password must be at least 8 characters long.' });
        }

        // The account comes from the token, never from the request body.
        const user = await prisma.user.findUnique({ where: { id: req.auth.id } });

        if (!user || !user.password || !(await bcrypt.compare(oldPassword, user.password))) {
            return res.status(401).json({ message: 'Incorrect old password.' });
        }

        const hashedPassword = await bcrypt.hash(newPassword, 10);

        await prisma.user.update({
            where: { id: user.id },
            data: { password: hashedPassword },
        });

        return res.status(200).json({
            success: true,
            message: "Password changed successfully.",
        });

    } catch (error) {
        console.error("Change Password Error:", error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
};
