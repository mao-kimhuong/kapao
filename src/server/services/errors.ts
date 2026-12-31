import { z } from "zod";

export type ServiceErrorCode =
  | "invalid"
  | "not_found"
  | "wallet_not_found"
  | "category_not_found"
  | "category_type"
  | "last_wallet"
  | "same_wallet"
  | "ai_off"
  | "ai_consent"
  | "ai_limit"
  | "ai_failed"
  | "ai_unreadable"
  | "not_allowed"
  | "invite_invalid"
  | "invite_own"
  | "members_full"
  | "rate_limited";

/** An expected failure. `code` maps to a message in the `errors` namespace. */
export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    public readonly field?: string,
  ) {
    super(code);
    this.name = "ServiceError";
  }
}

/** Parses input with zod, turning failures into ServiceError("invalid"). */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ServiceError("invalid", result.error.issues[0]?.path.join("."));
  }
  return result.data;
}

export const idSchema = z.uuid();

/** User ids come from the session; this guards against anything else. */
export function checkUserId(userId: string): string {
  if (!idSchema.safeParse(userId).success) throw new ServiceError("invalid", "userId");
  return userId;
}
