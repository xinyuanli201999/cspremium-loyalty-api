import { Router } from "express";
import * as rewardController from "../controllers/rewardController";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { createRewardSchema, updateRewardSchema } from "../validators";
import { uploadRewardImage } from "../middleware/upload";

const router = Router();

// Public — customers can view the active catalog
router.get("/", rewardController.list);
router.get("/:id", rewardController.getOne);

// Admin only
router.post("/", requireAuth, validateBody(createRewardSchema), rewardController.create);
router.put("/:id", requireAuth, validateBody(updateRewardSchema), rewardController.update);
router.delete("/:id", requireAuth, rewardController.remove);
router.post(
  "/:id/image",
  requireAuth,
  uploadRewardImage.single("image"),
  rewardController.uploadImage
);

export default router;
