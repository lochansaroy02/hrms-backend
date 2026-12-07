import express from "express";
import { createAdmin, getUsers, login, resetAdminPassword } from "../controllers/adminController.js";
import { requireCaptcha } from "../utils/captcha.js";
import { optionalAuth, requireSameAdmin } from "../middlewares/authMiddleware.js";
const router = express.Router();
// First admin can be created without a token; after that an admin token is required.
router.post("/create", optionalAuth, createAdmin);
// Admin login requires a captcha.
router.post("/login", requireCaptcha, login);
// Forgotten-password reset, guarded by the X-Reset-Secret header (see controller).
router.post("/reset-password", resetAdminPassword);
router.get("/get-users/:adminId", requireSameAdmin, getUsers);
export default router;
//# sourceMappingURL=adminRoutes.js.map