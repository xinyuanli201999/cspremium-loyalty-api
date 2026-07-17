import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import { listTransactions, exportTransactionsCsv } from "../services/transactionService";
import type { ListTransactionsQuery } from "../validators";

export const list = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const query = (req as AuthedRequest & { validatedQuery: ListTransactionsQuery }).validatedQuery;
  const result = await listTransactions(query);
  res.json({ data: result });
});

export const exportCsv = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const query = (req as AuthedRequest & { validatedQuery: ListTransactionsQuery }).validatedQuery;
  const csv = await exportTransactionsCsv(query);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=transactions.csv");
  res.send(csv);
});
