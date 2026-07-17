import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/errors";
import { env } from "../config/env";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: { message: `Route not found: ${req.method} ${req.originalUrl}` },
  });
}

// Postgres unique-violation code
const PG_UNIQUE_VIOLATION = "23505";
const PG_CHECK_VIOLATION = "23514";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
) {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      error: { message: err.message, details: err.details },
    });
  }

  const pgErr = err as { code?: string; constraint?: string; message?: string };

  if (pgErr?.code === PG_UNIQUE_VIOLATION) {
    return res.status(409).json({
      error: { message: "A record with this value already exists.", constraint: pgErr.constraint },
    });
  }

  if (pgErr?.code === PG_CHECK_VIOLATION) {
    return res.status(422).json({
      error: { message: "This action violates a data constraint (e.g. negative points).", constraint: pgErr.constraint },
    });
  }

  // eslint-disable-next-line no-console
  console.error(err);

  res.status(500).json({
    error: {
      message: "Something went wrong on our end.",
      stack: env.nodeEnv === "development" ? (err as Error)?.stack : undefined,
    },
  });
}
