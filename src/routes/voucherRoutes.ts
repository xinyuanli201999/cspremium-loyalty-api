import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { dollarAmount, voucherPurchaseSchema } from "../validators";
import { ForbiddenError, ValidationError } from "../utils/errors";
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
const batch = template.extend({ quantity: z.number().int().min(1).max(100) });
router.post("/batch", validateBody(batch), async (req: AuthedRequest, res) => {
  if (req.user?.role !== "admin") throw new ForbiddenError("Admin access required");
  const rows = await service.createVouchers(req.body, req.user.name, req.body.quantity);
  res.status(201).json({ data: rows });
});
router.put("/:id", validateBody(template.omit({ createdBy: true })), async (req: AuthedRequest, res) => {
  if (req.user?.role !== "admin") throw new ForbiddenError("Admin access required");
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new ValidationError("Invalid voucher ID");
  res.json({ data: await service.updateVoucher(id.data, req.body, req.user.name) });
});
router.delete("/:id", async (req: AuthedRequest, res) => {
  if (req.user?.role !== "admin") throw new ForbiddenError("Admin access required");
  const id = z.uuid().safeParse(req.params.id);
  if (!id.success) throw new ValidationError("Invalid voucher ID");
  await service.deleteVoucher(id.data, req.user.name);
  res.sendStatus(204);
});
const transfer = issue.extend({ fromCustomerId: z.uuid() });
router.post("/reassign", validateBody(transfer), async (req: AuthedRequest, res) => {
  if (req.user?.role !== "admin") throw new ForbiddenError("Admin access required");
  const { voucherId, fromCustomerId, customerId } = req.body;
  await service.reassignVoucher(voucherId, fromCustomerId, customerId, req.user.name);
  res.sendStatus(204);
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
