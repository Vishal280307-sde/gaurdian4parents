import test from "node:test";
import assert from "node:assert/strict";
import { analyzeScamText } from "./scamEngine.ts";
import {
  reconcileMultiLayerAssessment,
  type AiPassAssessment,
} from "./multiLayerFraudEngine.ts";
import {
  assertPublicRoutableHost,
  extractRegistrableDomain,
  investigateWebsiteLive,
  isPrivateOrReservedIp,
} from "./websiteInvestigator.ts";
import { verifyRecipientCredibility } from "./recipientCredibility.ts";

const unavailableAi = (engine: "primary_detection" | "independent_verification"): AiPassAssessment => ({
  engine,
  available: false,
  riskLevel: "UNKNOWN",
  urgencyOrManipulation: [],
  extractedEntities: { urls: [], upiIds: [], phones: [], organizations: [] },
  evidenceSummary: "AI unavailable",
  errorNote: "GEMINI_KEY_MISSING",
});

test("SSRF protection blocks private, loopback, link-local, and internal hosts", async () => {
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("10.0.0.5"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("192.168.1.10"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

  await assert.rejects(() => assertPublicRoutableHost("localhost"));
  await assert.rejects(() => assertPublicRoutableHost("169.254.169.254"));
});

test("Website investigator detects lookalike domains, shorteners, and multi-part TLDs", async () => {
  const reg = extractRegistrableDomain("login.sbi.co.in");
  assert.equal(reg.registrableDomain, "sbi.co.in");

  const lookalike = await investigateWebsiteLive("https://sbi-kyc-help.xyz/login", {
    allowNetworkProbe: false,
  });
  assert.equal(lookalike.lookalikeTarget, "SBI");
  assert.ok(lookalike.confirmedThreats.length > 0);

  const shortener = await investigateWebsiteLive("https://bit.ly/3xFakeLink", {
    allowNetworkProbe: false,
  });
  assert.equal(shortener.isShortener, true);
  assert.ok(shortener.suspiciousIndicators.length > 0);
});

test("Recipient credibility flags deceptive UPI lures and never labels unknown recipients fraudulent", async () => {
  const fakeUpi = await verifyRecipientCredibility({
    messageText: "SBI Official Refund: pay ₹1 to cashbackclaim88@ybl",
  });
  assert.equal(fakeUpi.status, "DISCREPANCY_DETECTED");
  assert.ok(fakeUpi.discrepancies.length > 0);

  const unknownUpi = await verifyRecipientCredibility({
    messageText: "Please send ₹500 to ramesh123@okaxis for dinner",
  });
  assert.equal(unknownUpi.status, "UNVERIFIED_PROVIDER_UNAVAILABLE");
  assert.equal(unknownUpi.discrepancies.length, 0);
});

test("Multi-layer reconciliation covers legitimate, fake, conflicting AI, HTTPS-malicious, and unavailable states", async () => {
  // 1. Legitimate banking message
  const legitDet = analyzeScamText("Your SBI A/c XX1234 is credited by Rs. 2,500 via IMPS.");
  const legitReport = reconcileMultiLayerAssessment({
    deterministic: legitDet,
    websites: [],
    recipient: await verifyRecipientCredibility({ messageText: "Rs. 2,500 credited" }),
    primaryAi: { ...unavailableAi("primary_detection"), available: true, riskLevel: "LOW" },
    independentAi: { ...unavailableAi("independent_verification"), available: true, riskLevel: "LOW" },
  });
  assert.equal(legitReport.finalRiskLevel, "LOW");

  // 2. Fake bank / credential theft + conflicting AI (AI cannot override confirmed threat)
  const fakeDet = analyzeScamText(
    "URGENT: Your HDFC account is blocked. Share OTP and visit http://hdfc-pan-verify.xyz"
  );
  const fakeSite = await investigateWebsiteLive("http://hdfc-pan-verify.xyz", {
    allowNetworkProbe: false,
  });
  const conflictReport = reconcileMultiLayerAssessment({
    deterministic: fakeDet,
    websites: [fakeSite],
    recipient: await verifyRecipientCredibility({ messageText: "HDFC OTP" }),
    primaryAi: { ...unavailableAi("primary_detection"), available: true, riskLevel: "LOW" },
    independentAi: { ...unavailableAi("independent_verification"), available: true, riskLevel: "HIGH" },
  });
  assert.equal(conflictReport.aiDisagreement, true);
  assert.equal(conflictReport.finalRiskLevel, "HIGH");

  // 3. Valid HTTPS but malicious content
  const httpsMaliciousSite = {
    ...(await investigateWebsiteLive("https://example-shop-check.com", { allowNetworkProbe: false })),
    tlsValid: true,
    hasPaymentOrCredentialForm: true,
    confirmedThreats: ["Website content requests sensitive credentials (OTP, PIN, CVV, or KYC update)."],
  };
  const httpsMalReport = reconcileMultiLayerAssessment({
    deterministic: analyzeScamText("Check this site"),
    websites: [httpsMaliciousSite],
    recipient: await verifyRecipientCredibility({ messageText: "Check this site" }),
    primaryAi: unavailableAi("primary_detection"),
    independentAi: unavailableAi("independent_verification"),
  });
  assert.equal(httpsMalReport.finalRiskLevel, "HIGH");

  // 4. Newly registered legitimate domain -> MODERATE caution
  const newDomainSite = {
    ...(await investigateWebsiteLive("https://freshclinic-india.com", { allowNetworkProbe: false })),
    domainAgeDays: 10,
    suspiciousIndicators: ["Newly registered domain (10 days old)."],
    unavailableChecks: [],
  };
  const newDomainReport = reconcileMultiLayerAssessment({
    deterministic: analyzeScamText("Book appointment at https://freshclinic-india.com"),
    websites: [newDomainSite],
    recipient: await verifyRecipientCredibility({ messageText: "Book appointment" }),
    primaryAi: unavailableAi("primary_detection"),
    independentAi: unavailableAi("independent_verification"),
  });
  assert.equal(newDomainReport.finalRiskLevel, "MODERATE");

  // 5. Unavailable external verification services with no clear signals -> UNKNOWN
  const unknownReport = reconcileMultiLayerAssessment({
    deterministic: analyzeScamText("See https://unknown-portal-example.com"),
    websites: [await investigateWebsiteLive("https://unknown-portal-example.com", { allowNetworkProbe: false })],
    recipient: await verifyRecipientCredibility({ messageText: "See portal" }),
    primaryAi: unavailableAi("primary_detection"),
    independentAi: unavailableAi("independent_verification"),
  });
  assert.equal(unknownReport.finalRiskLevel, "UNKNOWN");
});
