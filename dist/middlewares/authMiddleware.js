var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../configs/constant.js";
import prisma from "../utils/prisma.js";
/** Requires a valid `Authorization: Bearer <token>` header. */
export const requireAuth = (req, res, next) => {
    const header = req.headers.authorization;
    const token = (header === null || header === void 0 ? void 0 : header.startsWith("Bearer ")) ? header.slice(7) : undefined;
    if (!token) {
        return res.status(401).json({ success: false, message: "Authentication required." });
    }
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        if (!(payload === null || payload === void 0 ? void 0 : payload.id) || (payload.role !== "admin" && payload.role !== "user")) {
            return res.status(401).json({ success: false, message: "Invalid token." });
        }
        req.auth = payload;
        next();
    }
    catch (_a) {
        return res.status(401).json({ success: false, message: "Invalid or expired token." });
    }
};
/**
 * Attaches `req.auth` when a valid token is present, but lets the request
 * through without one. The handler decides what an anonymous caller may do.
 */
export const optionalAuth = (req, res, next) => {
    if (!req.headers.authorization)
        return next();
    requireAuth(req, res, next);
};
/** Requires a valid admin token. */
export const requireAdmin = (req, res, next) => {
    requireAuth(req, res, () => {
        var _a;
        if (((_a = req.auth) === null || _a === void 0 ? void 0 : _a.role) !== "admin") {
            return res.status(403).json({ success: false, message: "Admin access required." });
        }
        next();
    });
};
/** For admin routes with an `:adminId` param: the admin may only act as themselves. */
export const requireSameAdmin = (req, res, next) => {
    requireAdmin(req, res, () => {
        if (req.params.adminId !== req.auth.id) {
            return res.status(403).json({ success: false, message: "Forbidden." });
        }
        next();
    });
};
/**
 * Whether the caller may access the given user record:
 * the user themselves, or the admin who owns them.
 */
export const canAccessUser = (auth, user) => {
    if (auth.role === "user")
        return auth.id === user.id;
    return auth.id === user.adminId;
};
/** For routes with a `:id` (user id) param: allow the user themselves or their admin. */
export const requireUserAccess = (req, res, next) => {
    requireAuth(req, res, () => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const user = yield prisma.user.findUnique({
                where: { id: req.params.id },
                select: { id: true, adminId: true },
            });
            // Same response for "missing" and "not yours" so ids can't be probed.
            if (!user || !canAccessUser(req.auth, user)) {
                return res.status(404).json({ success: false, message: "User not found." });
            }
            next();
        }
        catch (error) {
            console.error("Access check failed:", error);
            res.status(500).json({ success: false, message: "Internal Server Error" });
        }
    }));
};
//# sourceMappingURL=authMiddleware.js.map