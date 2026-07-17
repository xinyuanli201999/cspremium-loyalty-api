import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import {
  listRewards,
  getRewardById,
  createReward,
  updateReward,
  deleteReward,
  setRewardImage,
} from "../services/rewardService";
import { uploadBufferToS3, deleteFromS3, keyFromPublicUrl } from "../services/uploadService";
import { ValidationError } from "../utils/errors";
import { paramStr } from "../utils/helpers";

export const list = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const status = req.query.status as "active" | "inactive" | undefined;
  const rewards = await listRewards(status);
  res.json({ data: rewards });
});

export const getOne = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const reward = await getRewardById(paramStr(req.params.id));
  res.json({ data: reward });
});

export const create = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const reward = await createReward(req.body, actor);
  res.status(201).json({ data: reward });
});

export const update = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const reward = await updateReward(paramStr(req.params.id), req.body, actor);
  res.json({ data: reward });
});

export const remove = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const id = paramStr(req.params.id);
  const existing = await getRewardById(id);
  await deleteReward(id, actor);

  const oldKey = keyFromPublicUrl(existing.image);
  if (oldKey) void deleteFromS3(oldKey);

  res.status(204).send();
});

export const uploadImage = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  if (!req.file) {
    throw new ValidationError("No image file was uploaded.");
  }

  const id = paramStr(req.params.id);
  const existing = await getRewardById(id);

  const { url } = await uploadBufferToS3(req.file.buffer, req.file.mimetype, req.file.originalname, "rewards");
  const reward = await setRewardImage(id, url, actor);

  // Best-effort: remove the image being replaced so old objects don't pile
  // up in the bucket. Never blocks the response — setRewardImage already
  // succeeded above.
  const oldKey = keyFromPublicUrl(existing.image);
  if (oldKey) void deleteFromS3(oldKey);

  res.json({ data: reward });
});
