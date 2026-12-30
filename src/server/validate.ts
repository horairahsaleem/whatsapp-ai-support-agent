export class ValidationError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ValidationError("Request body must be a JSON object");
  }
  return value as Record<string, unknown>;
}

export function requireString(
  value: unknown,
  field: string,
  options: { min?: number; max?: number; pattern?: RegExp } = {},
): string {
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be a string`, field);
  }
  const trimmed = value.trim();
  const min = options.min ?? 1;
  const max = options.max ?? 4096;
  if (trimmed.length < min) {
    throw new ValidationError(`${field} is required`, field);
  }
  if (trimmed.length > max) {
    throw new ValidationError(`${field} must be at most ${max} characters`, field);
  }
  if (options.pattern && !options.pattern.test(trimmed)) {
    throw new ValidationError(`${field} is invalid`, field);
  }
  return trimmed;
}

export function optionalString(value: unknown, field: string, max = 4096): string | undefined {
  if (value == null || value === "") return undefined;
  return requireString(value, field, { min: 1, max });
}

export function requireEnum<T extends string>(value: unknown, field: string, allowed: readonly T[]): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(", ")}`, field);
  }
  return value as T;
}

export function requireNumber(
  value: unknown,
  field: string,
  options: { min?: number; max?: number; integer?: boolean } = {},
): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw new ValidationError(`${field} must be a number`, field);
  }
  if (options.integer && !Number.isInteger(parsed)) {
    throw new ValidationError(`${field} must be an integer`, field);
  }
  if (options.min != null && parsed < options.min) {
    throw new ValidationError(`${field} must be at least ${options.min}`, field);
  }
  if (options.max != null && parsed > options.max) {
    throw new ValidationError(`${field} must be at most ${options.max}`, field);
  }
  return parsed;
}

export const PHONE_PATTERN = /^[0-9]{8,15}$/;
