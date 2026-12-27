export class CreditLimitExceededError extends Error {
  readonly quotedCredits: number;
  readonly maxCredits: number;

  constructor(quotedCredits: number, maxCredits: number, label = "operation") {
    super(
      `Credit guard aborted ${label}: Flow quoted ${quotedCredits} credits, exceeding max_credits=${maxCredits}. Raise max_credits if you approve this spend.`,
    );
    this.name = "CreditLimitExceededError";
    this.quotedCredits = quotedCredits;
    this.maxCredits = maxCredits;
  }
}

export function assertWithinCreditLimit(
  quotedCredits: number | null | undefined,
  maxCredits: number,
  label = "operation",
): number {
  if (!Number.isFinite(maxCredits) || maxCredits < 0) {
    throw new Error(`Invalid max_credits=${maxCredits}. Must be a non-negative finite number.`);
  }
  if (quotedCredits === null || quotedCredits === undefined || !Number.isFinite(quotedCredits)) {
    throw new Error(
      `Could not read credit quote for ${label}. Aborting to avoid unapproved credit spend.`,
    );
  }
  if (quotedCredits < 0) {
    throw new Error(`Invalid negative credit quote (${quotedCredits}) for ${label}.`);
  }
  if (quotedCredits > maxCredits) {
    throw new CreditLimitExceededError(quotedCredits, maxCredits, label);
  }
  return quotedCredits;
}
