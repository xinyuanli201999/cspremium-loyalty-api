import type { Request, Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import { loginAdmin, registerAdmin } from "../services/adminAuthService";
import { isProd } from "../config/env";
import type { AuthedRequest } from "../middleware/auth";

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax" as const,
  maxAge: 8 * 60 * 60 * 1000,
};

export const register = asyncRoute(async (req: Request, res: Response) => {
  const { user, token } = await registerAdmin(req.body);
  res.cookie("token", token, COOKIE_OPTIONS);
  res.status(201).json({ data: { user, token } });
});

export const login = asyncRoute(async (req: Request, res: Response) => {
  const { user, token } = await loginAdmin(req.body);
  res.cookie("token", token, COOKIE_OPTIONS);
  res.json({ data: { user, token } });
});

export const logout = asyncRoute(async (_req: Request, res: Response) => {
  res.clearCookie("token");
  res.status(204).send();
});

export const me = asyncRoute(async (req: AuthedRequest, res: Response) => {
  res.json({ data: { user: req.user } });
});
