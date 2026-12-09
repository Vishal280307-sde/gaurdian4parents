import test from "node:test";
import assert from "node:assert/strict";
import { buildInterventionAssessment } from "./interventionEngine.ts";

test("buildInterventionAssessment classifies high risk and includes honest non-blocking disclaimer", () => {
  const res = buildInterventionAssessment({
    source: "correlated_intelligence",
    evidence: [
      "Phone Fraud: Unknown caller requested KYC OTP",
      "Payment Signal: High-value transfer attempt during call",
    ],
    rawScore: 84,
    title: "Correlated Multi-Signal Safety Alert",
    titleHi: "संयुक्त बहु-संकेत सुरक्षा चेतावनी",
  });

  assert.equal(res.score, 84);
  assert.equal(res.riskLevel, "HIGH");
  assert.equal(res.verificationStatus, "HIGH RISK");
  assert.equal(res.stage, "warn");
  assert.ok(res.disclaimer.includes("does not block bank payments"));
  assert.ok(res.disclaimer.includes("never guarantees a transaction is safe"));
});

test("buildInterventionAssessment classifies moderate and low risk accurately without inventing safety guarantees", () => {
  const mod = buildInterventionAssessment({
    source: "link_inspection",
    evidence: ["Shortened URL redirects to unfamiliar domain"],
    rawScore: 48,
    title: "Suspicious Link Review",
    titleHi: "संदिग्ध लिंक समीक्षा",
  });
  assert.equal(mod.riskLevel, "MODERATE");
  assert.equal(mod.verificationStatus, "CAUTION");
  assert.equal(mod.stage, "guide");

  const low = buildInterventionAssessment({
    source: "qr_intelligence",
    evidence: [],
    rawScore: 10,
    title: "QR Inspection",
    titleHi: "QR जाँच",
  });
  assert.equal(low.riskLevel, "LOW");
  assert.equal(low.verificationStatus, "MANUAL VERIFICATION REQUIRED");
  assert.ok(!low.plainExplanation.toLowerCase().includes("guaranteed safe"));
});
