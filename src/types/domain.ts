export type UserRole = "customer" | "owner" | "admin";

export type AccountStatus = "active" | "suspended" | "pending_verification";

export type TurfApprovalStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "suspended";

export type BookingStatus =
  | "pending_owner_approval"
  | "accepted_awaiting_payment"
  | "payment_verification_pending"
  | "confirmed"
  | "completed"
  | "rejected"
  | "expired"
  | "cancellation_requested"
  | "cancelled"
  | "disputed"
  | "no_show";

export type PaymentStatus =
  | "not_submitted"
  | "evidence_submitted"
  | "verification_pending"
  | "verified"
  | "rejected"
  | "refunded"
  | "cash_pending"
  | "cash_received";

export type PaymentMethod =
  | "bkash"
  | "nagad"
  | "bank_transfer"
  | "cash_at_venue"
  | "other";

export type CommissionEntryType =
  | "accrual"
  | "adjustment"
  | "reversal"
  | "settlement";

export type NotificationChannel = "in_app" | "email" | "sms";

export interface PlatformPolicyDefaults {
  readonly defaultCommissionPercent: number;
  readonly ownerResponseDeadlineMinutes: number;
  readonly customerPaymentDeadlineMinutes: number;
  readonly defaultSlotDurationMinutes: number;
  readonly cashAtVenueEnabled: boolean;
}
