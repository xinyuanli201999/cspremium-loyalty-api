import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { UnauthorizedError } from "../utils/errors";
import type { AuthedRequestUser } from "../types";

export interface AuthedRequest extends Request {
  user?: AuthedRequestUser;
}

export function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const tokenFromHeader = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const token = tokenFromHeader ?? req.cookies?.token;

  if (!token) {
    return next(new UnauthorizedError("Sign in required"));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret) as AuthedRequestUser;
    req.user = payload;
    next();
  } catch {
    next(new UnauthorizedError("Session expired, please sign in again"));
  }
}
