import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../configs/constant.js";
import prisma from "../utils/prisma.js";

export type Role = "admin" | "user";

export interface AuthPayload {
    id: string;
    role: Role;
    name?: string;
    email?: string;
    employeeId?: string;
}

declare global {
    namespace Express {
        interface Request {
            auth?: AuthPayload;
        }
    }
}

/** Requires a valid `Authorization: Bearer <token>` header. */
export const requireAuth = (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

    if (!token) {
        return res.status(401).json({ success: false, message: "Authentication required." });
    }

    try {
        const payload = jwt.verify(token, JWT_SECRET) as AuthPayload;
        if (!payload?.id || (payload.role !== "admin" && payload.role !== "user")) {
            return res.status(401).json({ success: false, message: "Invalid token." });
        }
        req.auth = payload;
        next();
    } catch {
        return res.status(401).json({ success: false, message: "Invalid or expired token." });
    }
};

/**
 * Attaches `req.auth` when a valid token is present, but lets the request
 * through without one. The handler decides what an anonymous caller may do.
 */
export const optionalAuth = (req: Request, res: Response, next: NextFunction) => {
    if (!req.headers.authorization) return next();
    requireAuth(req, res, next);
};

/** Requires a valid admin token. */
export const requireAdmin = (req: Request, res: Response, next: NextFunction) => {
    requireAuth(req, res, () => {
        if (req.auth?.role !== "admin") {
            return res.status(403).json({ success: false, message: "Admin access required." });
        }
        next();
    });
};

/** For admin routes with an `:adminId` param: the admin may only act as themselves. */
export const requireSameAdmin = (req: Request, res: Response, next: NextFunction) => {
    requireAdmin(req, res, () => {
        if (req.params.adminId !== req.auth!.id) {
            return res.status(403).json({ success: false, message: "Forbidden." });
        }
        next();
    });
};

/**
 * Whether the caller may access the given user record:
 * the user themselves, or the admin who owns them.
 */
export const canAccessUser = (
    auth: AuthPayload,
    user: { id: string; adminId: string }
): boolean => {
    if (auth.role === "user") return auth.id === user.id;
    return auth.id === user.adminId;
};

/** For routes with a `:id` (user id) param: allow the user themselves or their admin. */
export const requireUserAccess = (req: Request, res: Response, next: NextFunction) => {
    requireAuth(req, res, async () => {
        try {
            const user = await prisma.user.findUnique({
                where: { id: req.params.id as string },
                select: { id: true, adminId: true },
            });
            // Same response for "missing" and "not yours" so ids can't be probed.
            if (!user || !canAccessUser(req.auth!, user)) {
                return res.status(404).json({ success: false, message: "User not found." });
            }
            next();
        } catch (error) {
            console.error("Access check failed:", error);
            res.status(500).json({ success: false, message: "Internal Server Error" });
        }
    });
};

/**
 * Guards the admin login endpoint behind the /admin/code gate. The frontend
 * sends the short-lived "admin-gate" token (from POST /admin/verify-code) in
 * the X-Admin-Gate header. When ADMIN_ACCESS_CODE is unset the gate is off and
 * requests pass through, so the app still works before a code is configured.
 */
export const requireAdminGate = (req: Request, res: Response, next: NextFunction) => {
    if (!process.env.ADMIN_ACCESS_CODE) {
        return next();
    }

    const token = req.header("x-admin-gate");
    if (!token) {
        return res.status(403).json({ success: false, message: "Admin access code required." });
    }

    try {
        const payload = jwt.verify(token, JWT_SECRET) as { scope?: string };
        if (payload?.scope !== "admin-gate") {
            throw new Error("wrong scope");
        }
        next();
    } catch {
        return res.status(403).json({ success: false, message: "Admin access expired. Enter the code again." });
    }
};
