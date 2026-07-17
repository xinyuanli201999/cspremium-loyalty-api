import { Router } from "express";
import * as transactionController from "../controllers/transactionController";
import { requireAuth } from "../middleware/auth";
import { validateQuery } from "../middleware/validate";
import { listTransactionsQuerySchema } from "../validators";

const router = Router();

router.get("/", requireAuth, validateQuery(listTransactionsQuerySchema), transactionController.list);
router.get(
  "/export/csv",
  requireAuth,
  validateQuery(listTransactionsQuerySchema),
  transactionController.exportCsv
);

export default router;
