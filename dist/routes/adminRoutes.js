import express from "express";
import { createAdmin, getUsers, login, resetAdminPassword, verifyAdminCode } from "../controllers/adminController.js";
import { requireCaptcha } from "../utils/captcha.js";
import { optionalAuth, requireAdminGate, requireSameAdmin } from "../middlewares/authMiddleware.js";
const router = express.Router();
// First admin can be created without a token; after that an admin token is required.
router.post("/create", optionalAuth, createAdmin);
// Unlocks the hidden admin login page: exchanges the access code for a gate token.
router.post("/verify-code", verifyAdminCode);
// Admin login is gated by the access code (X-Admin-Gate) and a captcha.
router.post("/login", requireAdminGate, requireCaptcha, login);
// Forgotten-password reset, guarded by the X-Reset-Secret header (see controller).
router.post("/reset-password", resetAdminPassword);
router.get("/get-users/:adminId", requireSameAdmin, getUsers);
export default router;
//# sourceMappingURL=adminRoutes.js.map