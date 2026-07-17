import { Router } from "express";
import * as dashboardController from "../controllers/dashboardController";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.get("/", requireAuth, dashboardController.overview);

export default router;
