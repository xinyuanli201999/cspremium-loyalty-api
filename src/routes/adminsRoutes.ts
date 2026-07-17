import { Router } from "express";
import * as adminManagementController from "../controllers/adminManagementController";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { adminRegisterSchema } from "../validators";

const router = Router();

router.get("/", requireAuth, adminManagementController.list);
router.post("/", requireAuth, validateBody(adminRegisterSchema), adminManagementController.create);
router.delete("/:id", requireAuth, adminManagementController.remove);

export default router;
