import express from "express";
import { changePassword, login } from "../controllers/authController.js";
import { createUser } from "../controllers/userController.js";
import { requireCaptcha } from "../utils/captcha.js";
import { requireAuth, requireSameAdmin } from "../middlewares/authMiddleware.js";
const router = express.Router();
router.post("/signup/:adminId", requireSameAdmin, createUser);
router.post("/login", requireCaptcha, login);
router.post("/change-password", requireAuth, changePassword);
export default router;
//# sourceMappingURL=authRoutes.js.map