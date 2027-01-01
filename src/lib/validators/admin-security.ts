import { z } from "zod";

export const createAdminApprovalSchema = z.object({
  actionType: z.enum([
    "promote_admin",
    "demote_admin",
    "suspend_admin",
    "reactivate_admin",
    "update_security_policy",
    "update_commission_policy",
  ]),
  targetUserId: z.string().uuid().optional().nullable(),
  payload: z.record(z.string(), z.unknown()).optional().default({}),
  reason: z
    .string()
    .trim()
    .min(10, "Provide a security justification of at least 10 characters.")
    .max(500),
});

export const decideAdminApprovalSchema = z.object({
  requestId: z.string().uuid("Valid approval request ID is required."),
  decision: z.enum(["approve", "reject", "cancel"]),
  notes: z.string().trim().max(500).optional(),
});

export const updateSecurityContactSchema = z.object({
  email: z.string().trim().email("Enter a valid security contact email address."),
  reason: z
    .string()
    .trim()
    .min(10, "Provide a justification of at least 10 characters.")
    .max(500),
});

export const recoverLatePaymentSchema = z.object({
  paymentId: z.string().uuid("Valid payment ID is required."),
  reason: z
    .string()
    .trim()
    .min(10, "Provide a detailed recovery reason of at least 10 characters.")
    .max(500),
});

export type CreateAdminApprovalInput = z.infer<typeof createAdminApprovalSchema>;
export type DecideAdminApprovalInput = z.infer<typeof decideAdminApprovalSchema>;
export type UpdateSecurityContactInput = z.infer<
  typeof updateSecurityContactSchema
>;
export type RecoverLatePaymentInput = z.infer<typeof recoverLatePaymentSchema>;
