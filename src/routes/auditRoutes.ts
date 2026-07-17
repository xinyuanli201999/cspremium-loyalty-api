import { Router } from "express";
import * as auditController from "../controllers/auditController";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.get("/", requireAuth, auditController.list);

export default router;
