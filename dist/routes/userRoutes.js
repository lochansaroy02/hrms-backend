import express from "express";
import { createUser, deleteUser, getBankDetails, getFamily, getNominee, getUserByEmployeeId, getUserById, resetPassword, updateUser } from "../controllers/userController.js";
import { requireAdmin, requireAuth, requireSameAdmin, requireUserAccess } from "../middlewares/authMiddleware.js";
const router = express.Router();
// Readable by the employee themselves or the admin who owns them.
router.get("/get-user/:id", requireUserAccess, getUserById);
router.get("/get-family/:id", requireUserAccess, getFamily);
router.get("/get-nominee/:id", requireUserAccess, getNominee);
router.get("/get-bank/:id", requireUserAccess, getBankDetails);
router.get("/by-employee/:employeeId", requireAuth, getUserByEmployeeId);
// Admin only (and only for their own employees).
router.post("/create-user/:adminId", requireSameAdmin, createUser);
router.put("/:id", requireAdmin, requireUserAccess, updateUser);
router.delete("/:id", requireAdmin, requireUserAccess, deleteUser);
router.patch("/:employeeId/reset-password", requireAdmin, resetPassword);
export default router;
//# sourceMappingURL=userRoutes.js.map