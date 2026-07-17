import { Router } from "express";
import * as pointsController from "../controllers/pointsController";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { addPointsSchema, redeemPointsSchema } from "../validators";

const router = Router();

router.post("/add", requireAuth, validateBody(addPointsSchema), pointsController.add);
router.post("/redeem", requireAuth, validateBody(redeemPointsSchema), pointsController.redeem);

export default router;
