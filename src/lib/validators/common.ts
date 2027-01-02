import { z } from "zod";

/**
 * Validates Bangladesh mobile numbers in local (01XXXXXXXXX) or E.164 (+8801XXXXXXXXX) format
 * and normalizes to E.164 (+8801XXXXXXXXX).
 */
export const bdMobilePhoneSchema = z
  .string()
  .trim()
  .regex(
    /^(?:\+?880|0)?1[3-9]\d{8}$/,
    "Enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX or +88017XXXXXXXX)",
  )
  .transform((value) => {
    const digits = value.replace(/\D/g, "");
    if (digits.startsWith("880") && digits.length === 13) {
      return `+${digits}`;
    }
    if (digits.startsWith("01") && digits.length === 11) {
      return `+88${digits}`;
    }
    return `+880${digits}`;
  });

export const uuidSchema = z.string().uuid("Invalid identifier format");

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export const dhakaDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format")
  .refine(isValidCalendarDate, "Enter a valid calendar date");

export const MAX_BDT_AMOUNT = 10_000_000;

export const bdtAmountSchema = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === "number" ? val.toFixed(2) : val.trim()))
  .refine(
    (val) => /^\d{1,8}(?:\.\d{1,2})?$/.test(val) && Number(val) <= MAX_BDT_AMOUNT,
    "Amount must be a valid non-negative BDT amount (up to 10,000,000 BDT with 2 decimal places)",
  );

export const positiveBdtAmountSchema = bdtAmountSchema.refine(
  (val) => Number(val) > 0,
  "Amount must be greater than 0 BDT",
);

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
