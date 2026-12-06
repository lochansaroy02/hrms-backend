import express from "express";
import { addPhoto, getImageKitAuth } from "../controllers/photoController.js";
import { requireAdmin, requireAuth } from "../middlewares/authMiddleware.js";
const router = express.Router();
router.post("/create", requireAuth, addPhoto);
router.get("/imagekit-auth", requireAdmin, getImageKitAuth);
export default router;
//# sourceMappingURL=photosRoutes.js.map