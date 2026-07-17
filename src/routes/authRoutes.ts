import { Router } from "express";
import * as authController from "../controllers/authController";
import { validateBody } from "../middleware/validate";
import { adminLoginSchema, adminRegisterSchema } from "../validators";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.post("/register", validateBody(adminRegisterSchema), authController.register);
router.post("/login", validateBody(adminLoginSchema), authController.login);
router.post("/logout", authController.logout);
router.get("/me", requireAuth, authController.me);

export default router;
