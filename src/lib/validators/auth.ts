import { z } from "zod";

import { bdMobilePhoneSchema, uuidSchema } from "@/lib/validators/common";

const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/\d/, "Password must contain at least one number");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(254);

export const customerRegisterSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(100, "Full name is too long"),
    email: emailSchema,
    phone: bdMobilePhoneSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
  portal: z.enum(["customer", "owner", "admin"]).default("customer"),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const inviteOwnerSchema = z.object({
  email: emailSchema,
  fullName: z.string().trim().min(2).max(100),
  businessName: z.string().trim().min(2).max(150),
  businessPhone: bdMobilePhoneSchema,
  city: z.string().trim().min(2).max(80).default("Dhaka"),
  businessAddress: z.string().trim().max(300).optional(),
});

export const suspendUserSchema = z
  .object({
    userId: uuidSchema,
    action: z.enum(["suspend", "reactivate"]),
    reason: z.string().trim().max(400).optional(),
  })
  .refine(
    (data) =>
      data.action === "reactivate" ||
      (data.reason !== undefined && data.reason.length >= 5),
    {
      message: "Provide a reason of at least 5 characters when suspending an account",
      path: ["reason"],
    },
  );

export type CustomerRegisterInput = z.infer<typeof customerRegisterSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type InviteOwnerInput = z.infer<typeof inviteOwnerSchema>;
export type SuspendUserInput = z.infer<typeof suspendUserSchema>;
