import { z } from "zod";

const phoneRegex = /^[0-9+\-\s()]{8,20}$/;

export const registerCustomerSchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters"),
  phone: z.string().trim().regex(phoneRegex, "Enter a valid phone number"),
  email: z.string().trim().email().optional().or(z.literal("")),
});

export const searchCustomerSchema = z.object({
  phone: z.string().trim().regex(phoneRegex, "Enter a valid phone number"),
});

export const updateCustomerSchema = z.object({
  name: z.string().trim().min(2).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  status: z.enum(["active", "inactive"]).optional(),
  tier: z.enum(["Standard", "Gold", "VIP"]).optional(),
});

export const listCustomersQuerySchema = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["all", "active", "inactive"]).optional().default("all"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(10),
  sortBy: z.enum(["name", "createdAt", "totalPoints"]).optional().default("createdAt"),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
});

export const dollarAmount = z.number().positive().max(999999999.99)
  .refine(value => Number(value.toFixed(2)) === value, "Use whole cents");

export const voucherPurchaseSchema = z.object({
  customerId: z.string().uuid(),
  voucherCode: z.string().uuid(),
  purchaseAmount: dollarAmount,
});

const manualPointsSchema = z.object({
  voucherCode: z.never().optional(),
  customerId: z.string().uuid("Select a valid customer"),
  points: z.coerce.number().int().positive("Points must be a positive whole number"),
  reason: z.string().trim().min(2, "Reason is required"),
  reference: z.string().trim().optional(),
  purchaseAmount: z.coerce.number().nonnegative().optional(),
  notes: z.string().trim().optional(),
  date: z.string().trim().optional(),
});

export const addPointsSchema = z.union([
  manualPointsSchema,
  voucherPurchaseSchema.extend({
    reason: z.string().trim().min(2).default("Voucher purchase"),
    reference: z.string().trim().optional(),
    notes: z.string().trim().optional(),
    points: z.never().optional(),
  }),
]);

export const redeemPointsSchema = z.object({
  customerId: z.string().uuid("Select a valid customer"),
  points: z.coerce.number().int().positive("Points must be a positive whole number"),
  rewardId: z.string().uuid().optional(),
  notes: z.string().trim().optional(),
});

export const listTransactionsQuerySchema = z.object({
  q: z.string().trim().optional(),
  type: z.enum(["all", "earn", "redeem", "adjustment"]).optional().default("all"),
  customerId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional().default(20),
});

export const createRewardSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  description: z.string().trim().optional().default(""),
  requiredPoints: z.coerce.number().int().positive("Required points must be positive"),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const updateRewardSchema = z.object({
  name: z.string().trim().min(2, "Name is required").optional(),
  description: z.string().trim().optional(),
  requiredPoints: z.coerce.number().int().positive("Required points must be positive").optional(),
  status: z.enum(["active", "inactive"]).optional(),
});

export const adminLoginSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const adminRegisterSchema = adminLoginSchema.extend({
  name: z.string().trim().min(2, "Name is required"),
});

export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
export type AddPointsInput = z.infer<typeof addPointsSchema>;
export type RedeemPointsInput = z.infer<typeof redeemPointsSchema>;
export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
export type CreateRewardInput = z.infer<typeof createRewardSchema>;
export type UpdateRewardInput = z.infer<typeof updateRewardSchema>;
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type AdminRegisterInput = z.infer<typeof adminRegisterSchema>;
