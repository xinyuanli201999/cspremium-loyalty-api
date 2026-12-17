import voucherRoutes from "./voucherRoutes";
import { Router } from "express";
import authRoutes from "./authRoutes";
import customerRoutes from "./customerRoutes";
import pointsRoutes from "./pointsRoutes";
import transactionRoutes from "./transactionRoutes";
import rewardRoutes from "./rewardRoutes";
import dashboardRoutes from "./dashboardRoutes";
import auditRoutes from "./auditRoutes";
import adminsRoutes from "./adminsRoutes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/customer", customerRoutes);
router.use("/customers", customerRoutes); // alias, plural form used by dashboard/admin UI
router.use("/points", pointsRoutes);
router.use("/vouchers", voucherRoutes);
router.use("/transactions", transactionRoutes);
router.use("/rewards", rewardRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/audit-log", auditRoutes);
router.use("/admins", adminsRoutes);

router.get("/health", (_req, res) => res.json({ status: "ok", time: new Date().toISOString() }));

export default router;
