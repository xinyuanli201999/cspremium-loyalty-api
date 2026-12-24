import { wallet } from "../services/voucherService";
import type { Response } from "express";
import { asyncRoute } from "../middleware/asyncRoute";
import type { AuthedRequest } from "../middleware/auth";
import {
  registerCustomer,
  findCustomerByPhone,
  findCustomerByToken,
  getCustomerById,
  listCustomers,
  updateCustomer,
  deactivateCustomer,
  reactivateCustomer,
  exportCustomersCsv,
  regenerateQrToken,
  deleteCustomer,
} from "../services/customerService";
import { getTransactionsForCustomer } from "../services/transactionService";
import { paramStr } from "../utils/helpers";
import type { ListCustomersQuery } from "../validators";

// Public — no auth required
export const publicRegister = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const customer = await registerCustomer(req.body);
  res.status(201).json({ data: customer });
});

export const publicSearch = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const customer = await findCustomerByPhone(req.body.phone);
  res.json({ data: customer });
});

export const publicGetByToken = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const customer = await findCustomerByToken(paramStr(req.params.token));
  const transactions = await getTransactionsForCustomer(customer.id);
  // Public phone lookup can reveal the card token. Keep redemption codes admin-only.
  const vouchers = (await wallet(customer.id)).map(({ name, amount, status, expiresAt }) => ({
    name, amount, status, expiresAt,
  }));
  res.json({ data: { customer, transactions, vouchers } });
});

// Admin — requires auth
export const adminList = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const query = (req as AuthedRequest & { validatedQuery: ListCustomersQuery }).validatedQuery;
  const result = await listCustomers(query);
  res.json({ data: result });
});

export const adminGetById = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const customer = await getCustomerById(paramStr(req.params.id));
  const transactions = await getTransactionsForCustomer(customer.id);
  res.json({ data: { customer, transactions } });
});

export const adminCreate = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const customer = await registerCustomer(req.body, actor);
  res.status(201).json({ data: customer });
});

export const adminUpdate = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const customer = await updateCustomer(paramStr(req.params.id), req.body, actor);
  res.json({ data: customer });
});

export const adminDeactivate = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const customer = await deactivateCustomer(paramStr(req.params.id), actor);
  res.json({ data: customer });
});

export const adminExportCsv = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const query = (req as AuthedRequest & { validatedQuery: ListCustomersQuery }).validatedQuery;
  const csv = await exportCustomersCsv(query);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=customers.csv");
  res.send(csv);
});

export const adminReactivate = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const customer = await reactivateCustomer(paramStr(req.params.id), actor);
  res.json({ data: customer });
});

export const adminRegenerateQrToken = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  const customer = await regenerateQrToken(paramStr(req.params.id), actor);
  res.json({ data: customer });
});

export const adminDelete = asyncRoute(async (req: AuthedRequest, res: Response) => {
  const actor = req.user?.name ?? "Admin";
  await deleteCustomer(paramStr(req.params.id), actor);
  res.status(204).send();
});
