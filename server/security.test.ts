import test from "node:test";
import assert from "node:assert/strict";
import {
  checkRateLimit,
  hashSecret,
  sanitizeAuditText,
  validateGender,
  validateProfilePictureDataUrl,
  verifySecret,
} from "./security.ts";

test("hashSecret and verifySecret round-trip with scrypt + timingSafeEqual", () => {
  const hash = hashSecret("SafeWord#2026");
  assert.equal(verifySecret("SafeWord#2026", hash), true);
  assert.equal(verifySecret("WrongWord", hash), false);
});

test("sanitizeAuditText redacts numeric identifiers and emails/UPI IDs", () => {
  const cleaned = sanitizeAuditText("User paid 9876543210 via scammer@okaxis");
  assert.ok(!cleaned.includes("9876543210"));
  assert.ok(!cleaned.includes("scammer@okaxis"));
  assert.ok(cleaned.includes("[REDACTED_NUM]"));
  assert.ok(cleaned.includes("[REDACTED_ID]"));
});

test("checkRateLimit enforces maxRequests within window", () => {
  const key = `test_bucket_${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 10_000), true);
  assert.equal(checkRateLimit(key, 2, 10_000), true);
  assert.equal(checkRateLimit(key, 2, 10_000), false);
});

test("validateGender and validateProfilePictureDataUrl reject invalid payloads", () => {
  assert.equal(validateGender("female"), "female");
  assert.throws(() => validateGender("invalid_value"));
  assert.throws(() =>
    validateProfilePictureDataUrl("data:image/png;base64,bm90LWEtcG5n")
  );
});
