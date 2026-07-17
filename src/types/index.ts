export type CustomerStatus = "active" | "inactive";
export type CustomerTier = "Standard" | "Gold" | "VIP";
export type TransactionType = "earn" | "redeem" | "adjustment";
export type RewardStatus = "active" | "inactive";
export type RedemptionStatus = "completed" | "pending";

export interface CustomerRow {
  id: string;
  member_id: string;
  name: string;
  phone: string;
  email: string | null;
  total_points: number;
  total_earned: number;
  total_redeemed: number;
  status: CustomerStatus;
  tier: CustomerTier;
  qr_token: string;
  created_at: Date;
  updated_at: Date;
}

export interface CustomerDTO {
  id: string;
  memberId: string;
  name: string;
  phone: string;
  email: string | null;
  totalPoints: number;
  totalEarned: number;
  totalRedeemed: number;
  status: CustomerStatus;
  tier: CustomerTier;
  qrToken: string;
  createdAt: Date;
  updatedAt: Date;
}

export function toCustomerDTO(row: CustomerRow): CustomerDTO {
  return {
    id: row.id,
    memberId: row.member_id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    totalPoints: row.total_points,
    totalEarned: row.total_earned,
    totalRedeemed: row.total_redeemed,
    status: row.status,
    tier: row.tier,
    qrToken: row.qr_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface PointTransactionRow {
  id: string;
  customer_id: string;
  type: TransactionType;
  points: number;
  balance_after: number;
  reason: string;
  reference: string;
  purchase_amount: string | null;
  notes: string | null;
  created_by: string;
  created_at: Date;
}

export interface PointTransactionDTO {
  id: string;
  customerId: string;
  type: TransactionType;
  points: number;
  balanceAfter: number;
  reason: string;
  reference: string;
  purchaseAmount: number | null;
  notes: string | null;
  createdBy: string;
  createdAt: Date;
}

export function toTransactionDTO(row: PointTransactionRow): PointTransactionDTO {
  return {
    id: row.id,
    customerId: row.customer_id,
    type: row.type,
    points: row.points,
    balanceAfter: row.balance_after,
    reason: row.reason,
    reference: row.reference,
    purchaseAmount: row.purchase_amount ? Number(row.purchase_amount) : null,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

export interface RewardRow {
  id: string;
  name: string;
  description: string;
  required_points: number;
  image: string | null;
  status: RewardStatus;
  created_at: Date;
  updated_at: Date;
}

export interface RewardDTO {
  id: string;
  name: string;
  description: string;
  requiredPoints: number;
  image: string | null;
  status: RewardStatus;
  createdAt: Date;
  updatedAt: Date;
}

export function toRewardDTO(row: RewardRow): RewardDTO {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    requiredPoints: row.required_points,
    image: row.image,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface RedemptionRow {
  id: string;
  customer_id: string;
  reward_id: string | null;
  point_transaction_id: string | null;
  points_used: number;
  status: RedemptionStatus;
  notes: string | null;
  created_at: Date;
}

export interface AdminRow {
  id: string;
  name: string;
  email: string;
  password: string;
  role: string;
  created_at: Date;
}

export interface AuthedRequestUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
