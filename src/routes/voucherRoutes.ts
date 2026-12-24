import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { dollarAmount, voucherPurchaseSchema } from "../validators";
import * as service from "../services/voucherService";

const router = Router();
const template = z.object({
  name: z.string().trim().min(1).max(120),
  createdBy: z.string().trim().min(1).max(120).optional(),
  amount: dollarAmount,
  expiryDate: z.iso.date().optional(),
  validityDays: z.number().int().min(1).max(3650).default(30),
  pointsCost: z.number().int().positive().max(2147483647).optional(),
});
const issue = z.object({ customerId: z.string().uuid(), voucherId: z.string().uuid() });

router.use(requireAuth);
router.get("/", async (_req, res) => {
  res.json({ data: await service.listVouchers() });
});
router.post("/", validateBody(template), async (req: AuthedRequest, res) => {
  res.status(201).json({ data: await service.createVoucher(req.body, req.user!.name) });
});
for (const action of ["issue", "exchange"]) {
  router.post("/" + action, validateBody(issue), async (req: AuthedRequest, res) => {
    const { customerId, voucherId } = req.body;
    const data = await service.issueVoucher(customerId, voucherId, action === "exchange", req.user!.name);
    res.status(201).json({ data });
  });
}
router.post("/validate", validateBody(voucherPurchaseSchema), async (req, res) => {
  const { customerId, voucherCodes, purchaseAmount } = req.body;
  res.json({ data: await service.quoteVoucher(customerId, voucherCodes, purchaseAmount) });
});

export default router;
