/**
 * Human-in-the-loop challenge detector.
 *
 * This module ONLY detects visible verification/challenge prompts so GemFlow
 * can bring the real Chrome window to the front and ask the user to resolve it.
 * It NEVER solves, bypasses, mints tokens for, or interferes with any challenge.
 */
export interface ChallengeSignal {
  detected: boolean;
  reason?: string;
}

const VISIBLE_CHALLENGE_PATTERNS: RegExp[] = [
  /verify\s+you\s+are\s+human/i,
  /confirm\s+you(?:'re|\s+are)\s+not\s+a\s+robot/i,
  /unusual\s+traffic/i,
  /verifique\s+que\s+voc[êe]\s+[ée]\s+humano/i,
  /recaptcha/i,
  /captcha/i,
  /security\s+check/i,
];

export function detectChallengeText(bodyText: string, url = ""): ChallengeSignal {
  if (/sorry\/index|accounts\.google\.com\/v3\/signin\/challenge/i.test(url)) {
    return {
      detected: true,
      reason: "Google requested interactive sign-in or verification in the Chrome window.",
    };
  }
  const sample = bodyText.slice(0, 4000);
  for (const re of VISIBLE_CHALLENGE_PATTERNS) {
    if (re.test(sample)) {
      return {
        detected: true,
        reason: "Verification challenge appeared in Google Flow. Please complete it directly in the opened Chrome window, then retry.",
      };
    }
  }
  return { detected: false };
}
