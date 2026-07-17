import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import {
  getDashboardStats,
  getMonthlyPoints,
  getMonthlyNewMembers,
  getRecentTransactions,
  getRecentMembers,
} from "../services/dashboardService";

export const overview = asyncRoute(async (_req: AuthedRequest, res: Response) => {
  const [stats, monthlyPoints, monthlyMembers, recentTransactions, recentMembers] = await Promise.all([
    getDashboardStats(),
    getMonthlyPoints(6),
    getMonthlyNewMembers(6),
    getRecentTransactions(6),
    getRecentMembers(5),
  ]);

  res.json({
    data: { stats, monthlyPoints, monthlyMembers, recentTransactions, recentMembers },
  });
});
