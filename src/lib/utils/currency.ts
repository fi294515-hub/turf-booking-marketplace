import { BUSINESS_CURRENCY_SYMBOL, BUSINESS_LOCALE } from "@/lib/config/constants";

/**
 * Formats an exact minor-unit amount (paisa, 1 BDT = 100 paisa) for display.
 * Financial arithmetic must always be performed in PostgreSQL NUMERIC or integer paisa,
 * never with IEEE-754 floating-point math.
 */
export function formatBdtFromPaisa(
  amountInPaisa: number,
  options?: { includeDecimals?: boolean },
): string {
  if (!Number.isSafeInteger(amountInPaisa)) {
    throw new RangeError("amountInPaisa must be a safe integer");
  }

  const isNegative = amountInPaisa < 0;
  const absolutePaisa = Math.abs(amountInPaisa);
  const wholeTaka = Math.floor(absolutePaisa / 100);
  const remainderPaisa = absolutePaisa % 100;

  const formattedWhole = new Intl.NumberFormat(BUSINESS_LOCALE).format(wholeTaka);
  const showDecimals = options?.includeDecimals ?? remainderPaisa > 0;
  const decimalPart = showDecimals
    ? `.${String(remainderPaisa).padStart(2, "0")}`
    : "";

  return `${isNegative ? "-" : ""}${BUSINESS_CURRENCY_SYMBOL}${formattedWhole}${decimalPart}`;
}

/**
 * Parses a PostgreSQL NUMERIC string (e.g. "2000.00") safely into integer paisa
 * without using floating-point multiplication.
 */
export function parseNumericStringToPaisa(numericValue: string): number {
  const trimmed = numericValue.trim();
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid monetary numeric string: "${numericValue}"`);
  }

  const [, sign, wholePart, fractionalPart = ""] = match;
  const paddedFraction = fractionalPart.padEnd(2, "0");
  const paisa = Number(wholePart) * 100 + Number(paddedFraction);

  if (!Number.isSafeInteger(paisa)) {
    throw new RangeError(`Monetary value exceeds safe integer range: "${numericValue}"`);
  }

  return sign ? -paisa : paisa;
}

/**
 * Computes commission in integer paisa from an integer paisa booking amount
 * and basis points (e.g. 10% = 1000 bps), using half-up integer rounding.
 */
export function calculateCommissionPaisa(
  bookingAmountPaisa: number,
  commissionBps: number,
): number {
  if (!Number.isSafeInteger(bookingAmountPaisa) || bookingAmountPaisa < 0) {
    throw new RangeError("bookingAmountPaisa must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(commissionBps) || commissionBps < 0 || commissionBps > 10000) {
    throw new RangeError("commissionBps must be an integer between 0 and 10000");
  }

  return Math.floor((bookingAmountPaisa * commissionBps + 5000) / 10000);
}
