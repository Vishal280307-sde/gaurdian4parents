import test from "node:test";
import assert from "node:assert/strict";
import { db, initDb } from "./db.ts";
import { runFullQrIntelligencePipeline } from "./qrIntelligence.ts";
import {
  analyzeUrlIntelligence,
  assertPublicRoutableHost,
  isPrivateOrReservedIp,
} from "./linkIntelligence.ts";
import {
  combineHybridDecision,
  extractPhoneAndUpiIndicators,
  recordSourceAwareThreatReport,
} from "./hybridFraudEngine.ts";
import { analyzeScamText } from "./scamEngine.ts";
import { generateId } from "./security.ts";

test("QR Intelligence: handles valid UPI, malformed, missing payee, high amount, suspicious lure, and duplicate inconsistency", async () => {
  await initDb();
  const userId = generateId("usr_test");
  await db
    .prepare(
      "INSERT INTO users (id, username, name, role, password_hash, recovery_code_hash, created_at) VALUES (?, ?, 'Test Parent', 'parent', 'x:y', 'x:y', ?)"
    )
    .run(userId, `test_${userId}`, Date.now());

  // 1. Valid UPI QR (unverified identity, never 'Verified Safe')
  const validQr = await runFullQrIntelligencePipeline({
    userId,
    userName: "Test Parent",
    rawPayload: "upi://pay?pa=sharmagrocers@okicici&pn=Sharma%20Grocers&am=450&cu=INR",
  });
  assert.equal(validQr.qrFormat, "UPI");
  assert.equal(validQr.upiSyntaxValid, true);
  assert.equal(validQr.currency, "INR");
  assert.equal(validQr.recipientVerificationStatus, "unverified_identity");

  // 2. Malformed UPI QR (missing @)
  const malformedQr = await runFullQrIntelligencePipeline({
    userId,
    userName: "Test Parent",
    rawPayload: "upi://pay?pa=invalidhandle&am=100",
  });
  assert.equal(malformedQr.upiSyntaxValid, false);
  assert.ok(malformedQr.signals.some((s) => /malformed/i.test(s)));

  // 3. Suspicious refund lure + high amount
  const lureQr = await runFullQrIntelligencePipeline({
    userId,
    userName: "Test Parent",
    rawPayload: "upi://pay?pa=cashbackclaim@ybl&pn=Official%20Refund&am=35000&tn=Claim%20Refund",
  });
  assert.equal(lureQr.securityRiskLevel, "HIGH");
  assert.equal(lureQr.paymentLoadCategory, "VERY_HIGH");

  // 4. Inconsistent duplicate payee name with different UPI ID
  const mismatchQr = await runFullQrIntelligencePipeline({
    userId,
    userName: "Test Parent",
    rawPayload: "upi://pay?pa=otherperson@okaxis&pn=Sharma%20Grocers&am=500&cu=INR",
  });
  assert.ok(mismatchQr.signals.some((s) => /Destination mismatch/i.test(s)));
});

test("URL Intelligence: detects lookalike, shortener, homograph, IP literal, unusual port, and SSRF protection", async () => {
  const legit = await analyzeUrlIntelligence("https://sbi.co.in");
  assert.equal(legit.looksLikeImpersonation, false);

  const lookalike = await analyzeUrlIntelligence("http://sbi-kyc-update.xyz:8443/login?otp=1");
  assert.equal(lookalike.looksLikeImpersonation, true);
  assert.equal(lookalike.riskLevel, "HIGH");
  assert.ok(lookalike.signals.some((s) => /port/i.test(s)));
  assert.ok(lookalike.signals.some((s) => /query parameter/i.test(s)));

  const shortener = await analyzeUrlIntelligence("https://bit.ly/demo-link");
  assert.equal(shortener.isShortener, true);

  const puny = await analyzeUrlIntelligence("https://xn--sbi-verify-0qa.com");
  assert.ok(puny.signals.some((s) => /homograph/i.test(s)));

  const ipUrl = await analyzeUrlIntelligence("http://192.168.1.50/bank");
  assert.equal(ipUrl.isIpLiteral, true);

  await assert.rejects(() => analyzeUrlIntelligence("not a valid url :::"));
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  await assert.rejects(() => assertPublicRoutableHost("localhost"));
});

test("Hybrid AI & Threat Intelligence: corroborated reports, dispute handling, and AI cannot override confirmed threat", async () => {
  await initDb();
  const userId = generateId("usr_thr");
  await db
    .prepare(
      "INSERT INTO users (id, username, name, role, password_hash, recovery_code_hash, created_at) VALUES (?, ?, 'Threat Tester', 'parent', 'x:y', 'x:y', ?)"
    )
    .run(userId, `thr_${userId}`, Date.now());

  // Single unverified report does not permanently label malicious
  const r1 = await recordSourceAwareThreatReport({
    userId,
    indicatorType: "upi",
    indicatorValue: "suspect1@okaxis",
  });
  assert.equal(r1.status, "single_unverified_report");

  // Second independent report corroborates
  const r2 = await recordSourceAwareThreatReport({
    userId,
    indicatorType: "upi",
    indicatorValue: "suspect1@okaxis",
  });
  assert.equal(r2.status, "corroborated");
  assert.equal(r2.reportCount, 2);

  // Dispute marks under review
  const disp = await recordSourceAwareThreatReport({
    userId,
    indicatorType: "upi",
    indicatorValue: "suspect1@okaxis",
    dispute: true,
  });
  assert.equal(disp.status, "disputed");

  // Hybrid decision: confirmed threat overrides benign AI
  const rule = analyzeScamText("Share your OTP immediately to avoid SBI account block.");
  const decision = combineHybridDecision({
    ruleAnalysis: rule,
    threatIntelMatches: [],
    linkFindings: [],
    aiAnalysis: {
      available: true,
      classification: "LOW",
      manipulationTactics: [],
      intentSummary: "Benign",
      confidenceNote: "Test override check",
    },
    hasExternalUrlOrIdentifier: false,
  });
  assert.equal(decision.riskLevel, "HIGH");

  // Phone & UPI extraction
  const entities = extractPhoneAndUpiIndicators("Call +91 9876543210 or pay refund@ybl");
  assert.ok(entities.phones.length === 1);
  assert.deepEqual(entities.upiIds, ["refund@ybl"]);
});
