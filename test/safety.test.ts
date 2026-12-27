import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC_DIR = path.resolve(import.meta.dirname, "..", "src");
const CHALLENGE_ALLOWLIST = path.normalize(path.join("src", "backends", "flow", "challenge.ts"));

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTs(full));
    } else if (entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

describe("static safety & ToS guard", () => {
  it("forbids grecaptcha token minting and private Flow endpoints in src/", () => {
    const files = walkTs(SRC_DIR);
    expect(files.length).toBeGreaterThan(5);

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.relative(path.resolve(SRC_DIR, ".."), file);
      const text = fs.readFileSync(file, "utf8");
      if (/grecaptcha/i.test(text)) {
        violations.push(`${rel}: contains forbidden token 'grecaptcha'`);
      }
      if (/aisandbox/i.test(text)) {
        violations.push(`${rel}: contains forbidden token 'aisandbox'`);
      }
      if (/batchexecute/i.test(text)) {
        violations.push(`${rel}: contains forbidden token 'batchexecute'`);
      }
      if (/recaptcha/i.test(text) && path.normalize(rel) !== CHALLENGE_ALLOWLIST) {
        violations.push(`${rel}: contains 'recaptcha' outside allowlisted challenge.ts`);
      }
    }

    expect(violations).toEqual([]);
  });
});
