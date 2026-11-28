import express from "express";
import requireAuthUser from "../middlewares/requireAuthUser.js";
import requireAdmin from "../middlewares/requireAdmin.js";
import {
  getAdminStats,
  listAdminUsers,
  updateUserVerification,
  updateUserMembership,
  updateUserStatus,
  updateUserRole,
  listAdminPlans,
  editAdminPlan,
  getAdminContent,
  editAdminContent,
  listAdminPosts,
  adminDeletePost,
  listAdminReports,
  resolveAdminReport,
} from "../controllers/adminController.js";

const router = express.Router();

// Enforce verified Firebase authentication + server-side admin RBAC on ALL admin endpoints
router.use(requireAuthUser, requireAdmin);

router.get("/stats", getAdminStats);

router.get("/users", listAdminUsers);
router.patch("/users/:userId/verification", updateUserVerification);
router.patch("/users/:userId/membership", updateUserMembership);
router.patch("/users/:userId/status", updateUserStatus);
router.patch("/users/:userId/role", updateUserRole);

router.get("/plans", listAdminPlans);
router.put("/plans/:key", editAdminPlan);

router.get("/content", getAdminContent);
router.put("/content", editAdminContent);

router.get("/posts", listAdminPosts);
router.delete("/posts/:tweetId", adminDeletePost);

router.get("/reports", listAdminReports);
router.patch("/reports/:reportId", resolveAdminReport);

export default router;
