import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import { listAdmins, createAdmin, deleteAdmin } from "../services/adminAuthService";
import { paramStr } from "../utils/helpers";

export const list = asyncRoute(async (_req: AuthedRequest, res: Response) => {
  const admins = await listAdmins();
  res.json({ data: admins });
});

export const create = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const admin = await createAdmin(req.body, actor);
  res.status(201).json({ data: admin });
});

export const remove = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const currentAdminId = req.user!.id;
  await deleteAdmin(paramStr(req.params.id), currentAdminId, actor);
  res.status(204).send();
});
