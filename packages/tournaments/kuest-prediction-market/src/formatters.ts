/**
 * Money helpers from kuest/prediction-market formatters.
 *
 * @module @debate-ai/kuest-prediction-market/formatters
 */

import { MICRO_UNIT } from "./constants";

const MICRO_DECIMALS = 6;
const MAX_TO_MICRO_INPUT_LENGTH = 120;
const MAX_TO_MICRO_DIGITS = 78;

function parseBoundedExponent(value: string) {
  const sign = value.startsWith("-") ? "-" : "";
  const digits = value.replace(/^[+-]/, "").replace(/^0+/, "") || "0";
  if (digits.length > String(MAX_TO_MICRO_DIGITS).length) {
    return null;
  }

  const exponent = Number.parseInt(`${sign}${digits}`, 10);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > MAX_TO_MICRO_DIGITS) {
    return null;
  }

  return exponent;
}

function roundDecimalToMicroUnits(value: string) {
  const normalized = value.trim();
  if (normalized.length > MAX_TO_MICRO_INPUT_LENGTH) {
    return null;
  }

  const match = normalized.match(/^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:e([+-]?\d+))?$/i);
  if (!match) {
    return null;
  }

  const [, sign, whole = "0", fraction = "", leadingFraction = "", exponentRaw] = match;
  const fractionDigits = fraction || leadingFraction;
  const exponent = exponentRaw ? parseBoundedExponent(exponentRaw) : 0;
  if (exponent === null) {
    return null;
  }

  const digits = `${whole || "0"}${fractionDigits}`.replace(/^0+/, "") || "0";
  if (digits === "0") {
    return 0n;
  }

  const scale = exponent + MICRO_DECIMALS - fractionDigits.length;
  if (scale >= 0) {
    if (digits.length + scale > MAX_TO_MICRO_DIGITS) {
      return null;
    }

    const microUnits = BigInt(digits) * 10n ** BigInt(scale);
    return sign === "-" ? -microUnits : microUnits;
  }

  const divisorExponent = Math.abs(scale);
  if (divisorExponent > digits.length + 1) {
    return 0n;
  }

  const integer = BigInt(digits);
  const divisor = 10n ** BigInt(divisorExponent);
  const quotient = integer / divisor;
  const remainder = integer % divisor;
  let microUnits = quotient;

  if (remainder * 2n >= divisor) {
    microUnits += 1n;
  }

  if (microUnits.toString().length > MAX_TO_MICRO_DIGITS) {
    return null;
  }

  return sign === "-" ? -microUnits : microUnits;
}

/** Unit price (0–1) → cents with one decimal place; nullish → null. */
export function toCents(value?: string | number | null) {
  if (value === null || value === undefined) {
    return null;
  }

  const numeric = typeof value === "string" ? Number(value) : value;
  const normalized = Number.isFinite(numeric) ? Math.min(Math.max(numeric, 0), 1) : 0.5;

  return Number((normalized * 100).toFixed(1));
}

/** Decimal amount → micro-units as a decimal string. */
export function toMicro(amount: string | number): string {
  if (typeof amount === "number" && !Number.isFinite(amount)) {
    return "0";
  }

  return roundDecimalToMicroUnits(String(amount))?.toString() ?? "0";
}

/** Micro-units → decimal string with fixed precision. */
export function fromMicro(amount: string | number, precision: number = 1): string {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return (0).toFixed(precision);
  }
  return (numeric / MICRO_UNIT).toFixed(precision);
}

/** Whole US cents (integer) as `$12.50`. */
export function formatUsdCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.floor(cents));
  return `${sign}$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
