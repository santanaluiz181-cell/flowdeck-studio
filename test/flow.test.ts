import { describe, expect, it } from "vitest";
import { inEnglish } from "../src/backends/flow/chrome.js";
import { FLOW_SELECTORS, type SelectorKey } from "../src/backends/flow/selectors.js";
import { parseCreditsText, parsePlanFromPanelText } from "../src/backends/flow/session.js";
import { parseQuoteCredits } from "../src/backends/flow/quote.js";
import { detectMediaFormat } from "../src/backends/flow/download.js";
import { assertWithinCreditLimit, CreditLimitExceededError } from "../src/backends/credit-guard.js";

describe("Flow driver helpers (Phase 2)", () => {
  it("forces hl=en while preserving existing query parameters", () => {
    expect(inEnglish("https://flow.google.com/")).toBe("https://flow.google.com/?hl=en");
    expect(inEnglish("https://flow.google.com/project/abc?hl=pt-BR&foo=1")).toBe(
      "https://flow.google.com/project/abc?hl=en&foo=1",
    );
  });

  it("ensures every required selector has at least 2 fallback strategies", () => {
    const keys = Object.keys(FLOW_SELECTORS) as SelectorKey[];
    expect(keys.length).toBeGreaterThanOrEqual(15);
    for (const key of keys) {
      const entry = FLOW_SELECTORS[key];
      if (entry.required) {
        expect(entry.strategies.length, `${key} needs >=2 strategies`).toBeGreaterThanOrEqual(2);
      }
      expect(entry.strategies.length, `${key} needs >=1 strategy`).toBeGreaterThanOrEqual(1);
    }
  });

  it("parses Flow account credits and plan text safely", () => {
    expect(parseCreditsText("Google Flow credits: 1,250")).toBe(1250);
    expect(parseCreditsText("PRO Switch account 1,050 Google Flow credits Resets Jan 15 at 4:35 PM")).toBe(1050);
    expect(parseCreditsText("0 credits")).toBe(0);
    expect(parseCreditsText("no numbers here")).toBeNull();
    expect(parseCreditsText(null)).toBeNull();
    expect(parsePlanFromPanelText("User Name PRO 1,050 Google Flow credits")).toBe("Google AI PRO");
    expect(parsePlanFromPanelText("ULTRA plan active")).toBe("Google AI ULTRA");
    expect(parsePlanFromPanelText("no plan here")).toBeUndefined();
  });

  it("parses Flow composer credit quote and enforces credit guard", () => {
    expect(parseQuoteCredits("20 credits")).toBe(20);
    expect(parseQuoteCredits("1,000 credits")).toBe(1000);
    expect(parseQuoteCredits("1 credit")).toBe(1);
    expect(parseQuoteCredits("Free preview")).toBeNull();

    const quote = parseQuoteCredits("25 credits");
    expect(() => assertWithinCreditLimit(quote, 20, "video")).toThrow(CreditLimitExceededError);
    expect(assertWithinCreditLimit(parseQuoteCredits("5 credits"), 5, "image")).toBe(5);
  });

  it("detects media formats via magic bytes", () => {
    expect(detectMediaFormat(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual({
      ext: ".png",
      mimeType: "image/png",
    });
    expect(detectMediaFormat(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      ext: ".jpg",
      mimeType: "image/jpeg",
    });
    expect(detectMediaFormat(Buffer.from("RIFF\x00\x00\x00\x00WEBP", "latin1"))).toEqual({
      ext: ".webp",
      mimeType: "image/webp",
    });
    expect(detectMediaFormat(Buffer.from("\x00\x00\x00\x18ftypmp42", "latin1"))).toEqual({
      ext: ".mp4",
      mimeType: "video/mp4",
    });
    expect(detectMediaFormat(Buffer.from("GIF89a", "ascii"))).toEqual({
      ext: ".gif",
      mimeType: "image/gif",
    });
    expect(detectMediaFormat(Buffer.from("unknown"))).toEqual({
      ext: ".bin",
      mimeType: "application/octet-stream",
    });
  });
});
