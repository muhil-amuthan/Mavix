import express from "express";
import requireAuthUser from "../middlewares/requireAuthUser.js";
import {
  getMySubscription,
  listPlans,
  getSubscriptionHistory,
} from "../controllers/subscriptionController.js";

const router = express.Router();

router.get("/plans", listPlans);
router.get("/me", requireAuthUser, getMySubscription);
router.get("/history", requireAuthUser, getSubscriptionHistory);

export default router;
