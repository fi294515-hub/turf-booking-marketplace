import type {
  BookingStatus,
  PaymentStatus,
  PlatformPolicyDefaults,
  TurfApprovalStatus,
  UserRole,
} from "@/types/domain";

export const APP_NAME = "TurfBD Marketplace";
export const BUSINESS_TIMEZONE = "Asia/Dhaka";
export const BUSINESS_TIMEZONE_OFFSET = "+06:00";
export const BUSINESS_CURRENCY_CODE = "BDT";
export const BUSINESS_CURRENCY_SYMBOL = "৳";
export const BUSINESS_LOCALE = "en-BD";

/**
 * Fallback defaults used only when reading initial platform policy seed values.
 * Runtime business rules must be read from the `platform_settings` database table
 * once Phase 1 is deployed (never hardcode business policies in feature logic).
 */
export const DEFAULT_PLATFORM_POLICIES: PlatformPolicyDefaults = {
  defaultCommissionPercent: 10,
  ownerResponseDeadlineMinutes: 15,
  customerPaymentDeadlineMinutes: 15,
  defaultSlotDurationMinutes: 60,
  cashAtVenueEnabled: false,
} as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  customer: "Customer",
  owner: "Turf Owner",
  admin: "Administrator",
};

export const TURF_APPROVAL_LABELS: Record<TurfApprovalStatus, string> = {
  draft: "Draft",
  pending_review: "Pending Review",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending_owner_approval: "Pending Owner Approval",
  accepted_awaiting_payment: "Accepted — Awaiting Payment",
  payment_verification_pending: "Payment Verification Pending",
  confirmed: "Confirmed",
  completed: "Completed",
  rejected: "Rejected",
  expired: "Expired",
  cancellation_requested: "Cancellation Requested",
  cancelled: "Cancelled",
  disputed: "Disputed",
  no_show: "No-Show",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  not_submitted: "Not Submitted",
  evidence_submitted: "Evidence Submitted",
  verification_pending: "Verification Pending",
  verified: "Verified",
  rejected: "Rejected",
  refunded: "Refunded",
  cash_pending: "Cash Pending",
  cash_received: "Cash Received",
};

export const ROLE_DASHBOARD_ROUTES: Record<UserRole, string> = {
  customer: "/account",
  owner: "/owner",
  admin: "/admin",
};
