import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import { addPoints, redeemPoints } from "../services/pointsService";

export const add = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const result = await addPoints(req.body, actor);
  res.status(201).json({ data: result });
});

export const redeem = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const result = await redeemPoints(req.body, actor);
  res.status(201).json({ data: result });
});
