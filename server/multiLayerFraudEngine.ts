import { Type } from "@google/genai";
import {
  extractGeminiResponseText,
  generateContentWithModelFallback,
  getActiveGeminiModel,
  getAiClient,
  isGeminiConfigured,
  redactSensitive,
} from "./ai.ts";
import { extractUrlsFromText } from "./linkIntelligence.ts";
import { analyzeScamText, type ScamAnalysisResult } from "./scamEngine.ts";
import {
  investigateWebsiteLive,
  type LiveWebsiteInvestigation,
} from "./websiteInvestigator.ts";
import {
  verifyRecipientCredibility,
  type RecipientCredibilityReport,
} from "./recipientCredibility.ts";

export type MultiLayerRiskLevel = "LOW" | "MODERATE" | "HIGH" | "UNKNOWN";

export interface AiPassAssessment {
  engine: "primary_detection" | "independent_verification";
  available: boolean;
  riskLevel: MultiLayerRiskLevel;
  urgencyOrManipulation: string[];
  extractedEntities: {
    urls: string[];
    upiIds: string[];
    phones: string[];
    organizations: string[];
  };
  evidenceSummary: string;
  challengesOrContradictions?: string[];
  errorNote?: string;
}

export interface MultiLayerFraudReport {
  finalRiskLevel: MultiLayerRiskLevel;
  headline: string;
  headlineHi: string;
  primaryAiAnalysis: AiPassAssessment;
  independentAiAnalysis: AiPassAssessment;
  aiDisagreement: boolean;
  reconciliationNote: string;
  websiteInvestigations: LiveWebsiteInvestigation[];
  recipientVerification: RecipientCredibilityReport;
  confirmedIndicators: string[];
  suspiciousIndicators: string[];
  unverifiedClaims: string[];
  missingInformation: string[];
  reasons: string[];
  elderlyExplanation: string;
  elderlyExplanationHi: string;
  recommendedAction: string;
  recommendedActionHi: string;
  sources: string[];
  checkedAt: number;
  latencyMs: number;
}

async function runPrimaryAiPass(messageText: string): Promise<AiPassAssessment> {
  if (!isGeminiConfigured()) {
    return {
      engine: "primary_detection",
      available: false,
      riskLevel: "UNKNOWN",
      urgencyOrManipulation: [],
      extractedEntities: { urls: [], upiIds: [], phones: [], organizations: [] },
      evidenceSummary: "Gemini AI unavailable (API key not configured).",
      errorNote: "GEMINI_KEY_MISSING",
    };
  }

  try {
    const ai = getAiClient();
    const response = await generateContentWithModelFallback(
      ai,
      getActiveGeminiModel(),
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Analyze this message for fraud/scam indicators, urgency, threats, impersonation, OTP/PIN/password requests, payment instructions, and extract entities.\n\nMessage:\n${redactSensitive(messageText)}`,
              },
            ],
          },
        ],
        config: {
          temperature: 0.15,
          systemInstruction:
            "You are Analysis Engine A (Primary Fraud Detector). Return strict JSON classifying riskLevel as LOW, MODERATE, HIGH, or UNKNOWN based ONLY on observed evidence in the text. Never invent facts.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              riskLevel: { type: Type.STRING },
              urgencyOrManipulation: { type: Type.ARRAY, items: { type: Type.STRING } },
              urls: { type: Type.ARRAY, items: { type: Type.STRING } },
              upiIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              phones: { type: Type.ARRAY, items: { type: Type.STRING } },
              organizations: { type: Type.ARRAY, items: { type: Type.STRING } },
              evidenceSummary: { type: Type.STRING },
            },
            required: ["riskLevel", "urgencyOrManipulation", "evidenceSummary"],
          },
        },
      },
      { timeoutMs: 12000, maxRetries: 1 }
    );

    const raw = extractGeminiResponseText(response);
    const parsed = JSON.parse(raw) as {
      riskLevel?: string;
      urgencyOrManipulation?: string[];
      urls?: string[];
      upiIds?: string[];
      phones?: string[];
      organizations?: string[];
      evidenceSummary?: string;
    };
    const level = (["LOW", "MODERATE", "HIGH", "UNKNOWN"].includes(String(parsed.riskLevel))
      ? parsed.riskLevel
      : "UNKNOWN") as MultiLayerRiskLevel;

    return {
      engine: "primary_detection",
      available: true,
      riskLevel: level,
      urgencyOrManipulation: (parsed.urgencyOrManipulation || []).slice(0, 6),
      extractedEntities: {
        urls: (parsed.urls || []).slice(0, 5),
        upiIds: (parsed.upiIds || []).slice(0, 5),
        phones: (parsed.phones || []).slice(0, 5),
        organizations: (parsed.organizations || []).slice(0, 5),
      },
      evidenceSummary: String(parsed.evidenceSummary || "Primary AI analysis completed."),
    };
  } catch (err) {
    return {
      engine: "primary_detection",
      available: false,
      riskLevel: "UNKNOWN",
      urgencyOrManipulation: [],
      extractedEntities: { urls: [], upiIds: [], phones: [], organizations: [] },
      evidenceSummary: "Primary AI pass failed or timed out.",
      errorNote: err instanceof Error ? err.message : "AI_ERROR",
    };
  }
}

async function runIndependentAiPass(
  messageText: string,
  primary: AiPassAssessment
): Promise<AiPassAssessment> {
  if (!isGeminiConfigured()) {
    return {
      engine: "independent_verification",
      available: false,
      riskLevel: "UNKNOWN",
      urgencyOrManipulation: [],
      extractedEntities: { urls: [], upiIds: [], phones: [], organizations: [] },
      evidenceSummary: "Independent AI verification unavailable (API key not configured).",
      challengesOrContradictions: [],
      errorNote: "GEMINI_KEY_MISSING",
    };
  }

  try {
    const ai = getAiClient();
    const response = await generateContentWithModelFallback(
      ai,
      getActiveGeminiModel(),
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Original Message:\n${redactSensitive(messageText)}\n\nPrimary Engine A Assessment:\nRisk: ${primary.riskLevel}\nSummary: ${primary.evidenceSummary}\n\nIndependently verify the original message. Challenge Engine A for false positives, missed threats, or unsupported claims.`,
              },
            ],
          },
        ],
        config: {
          temperature: 0.25,
          systemInstruction:
            "You are Analysis Engine B (Independent Fraud Verifier). Independently evaluate the message and challenge Engine A. Return strict JSON with riskLevel (LOW, MODERATE, HIGH, UNKNOWN), challengesOrContradictions, and evidenceSummary.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              riskLevel: { type: Type.STRING },
              challengesOrContradictions: { type: Type.ARRAY, items: { type: Type.STRING } },
              evidenceSummary: { type: Type.STRING },
            },
            required: ["riskLevel", "challengesOrContradictions", "evidenceSummary"],
          },
        },
      },
      { timeoutMs: 12000, maxRetries: 1 }
    );

    const raw = extractGeminiResponseText(response);
    const parsed = JSON.parse(raw) as {
      riskLevel?: string;
      challengesOrContradictions?: string[];
      evidenceSummary?: string;
    };
    const level = (["LOW", "MODERATE", "HIGH", "UNKNOWN"].includes(String(parsed.riskLevel))
      ? parsed.riskLevel
      : "UNKNOWN") as MultiLayerRiskLevel;

    return {
      engine: "independent_verification",
      available: true,
      riskLevel: level,
      urgencyOrManipulation: [],
      extractedEntities: { urls: [], upiIds: [], phones: [], organizations: [] },
      challengesOrContradictions: (parsed.challengesOrContradictions || []).slice(0, 5),
      evidenceSummary: String(parsed.evidenceSummary || "Independent verification completed."),
    };
  } catch (err) {
    return {
      engine: "independent_verification",
      available: false,
      riskLevel: "UNKNOWN",
      urgencyOrManipulation: [],
      extractedEntities: { urls: [], upiIds: [], phones: [], organizations: [] },
      evidenceSummary: "Independent AI verification failed or timed out.",
      challengesOrContradictions: [],
      errorNote: err instanceof Error ? err.message : "AI_ERROR",
    };
  }
}

export function reconcileMultiLayerAssessment(params: {
  deterministic: ScamAnalysisResult;
  websites: LiveWebsiteInvestigation[];
  recipient: RecipientCredibilityReport;
  primaryAi: AiPassAssessment;
  independentAi: AiPassAssessment;
  checkedAt?: number;
  latencyMs?: number;
}): MultiLayerFraudReport {
  const checkedAt = params.checkedAt ?? Date.now();
  const latencyMs = params.latencyMs ?? 0;

  const confirmedIndicators: string[] = [];
  const suspiciousIndicators: string[] = [];
  const unverifiedClaims: string[] = [];
  const missingInformation: string[] = [];
  const sources = new Set<string>(["Guardian Deterministic Scam Engine"]);

  // 1. Deterministic scam signals
  if (params.deterministic.level === "CRITICAL" || params.deterministic.level === "HIGH") {
    confirmedIndicators.push(...params.deterministic.signals);
  } else if (params.deterministic.signals.length > 0) {
    suspiciousIndicators.push(...params.deterministic.signals);
  }

  // 2. Website investigation signals
  for (const site of params.websites) {
    sources.add("Guardian Website & TLS/RDAP Investigator");
    confirmedIndicators.push(...site.confirmedThreats);
    suspiciousIndicators.push(...site.suspiciousIndicators);
    missingInformation.push(...site.unavailableChecks);
  }

  // 3. Recipient credibility signals
  if (params.recipient.status !== "NO_RECIPIENT_FOUND") {
    sources.add(params.recipient.evidenceSource);
    confirmedIndicators.push(...params.recipient.discrepancies);
    unverifiedClaims.push(...params.recipient.unverifiedNotes);
  }

  // 4. AI availability & disagreement tracking
  if (params.primaryAi.available) {
    sources.add("Gemini Primary Analysis (Engine A)");
  } else {
    missingInformation.push(`Engine A unavailable: ${params.primaryAi.errorNote || "offline"}`);
  }
  if (params.independentAi.available) {
    sources.add("Gemini Independent Verification (Engine B)");
  } else {
    missingInformation.push(`Engine B unavailable: ${params.independentAi.errorNote || "offline"}`);
  }

  const aiDisagreement =
    params.primaryAi.available &&
    params.independentAi.available &&
    params.primaryAi.riskLevel !== params.independentAi.riskLevel;

  // 5. Strict evidence-first final decision (AI cannot override confirmed threat intelligence)
  let finalRiskLevel: MultiLayerRiskLevel = "LOW";
  let reconciliationNote = "All available layers agree on the assessment.";

  if (confirmedIndicators.length > 0) {
    finalRiskLevel = "HIGH";
    reconciliationNote = aiDisagreement
      ? "Engine A and Engine B disagreed, but confirmed threat evidence enforces HIGH RISK."
      : "Confirmed threat indicators support HIGH RISK classification.";
  } else if (
    suspiciousIndicators.length > 0 ||
    params.deterministic.level === "MEDIUM" ||
    (params.primaryAi.available && params.primaryAi.riskLevel === "HIGH") ||
    (params.independentAi.available && params.independentAi.riskLevel === "HIGH") ||
    (params.primaryAi.available && params.primaryAi.riskLevel === "MODERATE") ||
    (params.independentAi.available && params.independentAi.riskLevel === "MODERATE")
  ) {
    finalRiskLevel = "MODERATE";
    reconciliationNote = aiDisagreement
      ? "Engine A and Engine B disagreed; escalated to MODERATE caution until independently verified."
      : "Suspicious indicators require caution and independent verification.";
  } else if (
    missingInformation.length > 0 &&
    !params.primaryAi.available &&
    !params.independentAi.available &&
    params.deterministic.signals.length === 0 &&
    (params.websites.length > 0 || params.recipient.upiIds.length > 0)
  ) {
    finalRiskLevel = "UNKNOWN";
    reconciliationNote =
      "External verification services and AI analysis were unavailable, leaving insufficient evidence for a reliable determination.";
  } else {
    finalRiskLevel = "LOW";
  }

  const reasons = [...new Set([...confirmedIndicators, ...suspiciousIndicators])].slice(0, 6);
  if (reasons.length === 0 && finalRiskLevel === "UNKNOWN") {
    reasons.push("Insufficient verified evidence because external/AI checks were unavailable.");
  }

  const headline =
    finalRiskLevel === "HIGH"
      ? "HIGH RISK — DO NOT PAY OR SHARE CODES"
      : finalRiskLevel === "MODERATE"
        ? "MODERATE RISK — VERIFY BEFORE ACTING"
        : finalRiskLevel === "UNKNOWN"
          ? "UNKNOWN — INSUFFICIENT VERIFICATION DATA"
          : "LOW RISK — NO KNOWN THREAT MATCHED";

  const headlineHi =
    finalRiskLevel === "HIGH"
      ? "उच्च जोखिम — भुगतान न करें और OTP साझा न करें"
      : finalRiskLevel === "MODERATE"
        ? "मध्यम जोखिम — आगे बढ़ने से पहले पुष्टि करें"
        : finalRiskLevel === "UNKNOWN"
          ? "अज्ञात — पर्याप्त सत्यापन डेटा उपलब्ध नहीं"
          : "कम जोखिम — कोई ज्ञात खतरा नहीं मिला";

  const elderlyExplanation =
    finalRiskLevel === "HIGH"
      ? "Strong warning signs of a scam or impersonation were found. Pause immediately and do not send money or share any PIN/OTP."
      : finalRiskLevel === "MODERATE"
        ? "Some details look suspicious or could not be confirmed. Double-check with your family or bank's official number."
        : finalRiskLevel === "UNKNOWN"
          ? "We could not reach external verification services to confirm this item. Treat it carefully and ask a family member."
          : "No known scam indicators were found in checked records, though you should still confirm the sender directly.";

  const elderlyExplanationHi =
    finalRiskLevel === "HIGH"
      ? "धोखाधड़ी या नकली पहचान के स्पष्ट संकेत मिले हैं। तुरंत रुकें, पैसे न भेजें और OTP/PIN साझा न करें।"
      : finalRiskLevel === "MODERATE"
        ? "कुछ संकेत संदिग्ध हैं या सत्यापित नहीं हो सके। परिवार या बैंक के आधिकारिक नंबर से पुष्टि करें।"
        : finalRiskLevel === "UNKNOWN"
          ? "बाहरी सत्यापन सेवाएँ उपलब्ध न होने के कारण इसकी पुष्टि नहीं हो सकी। सावधानी रखें और परिवार से पूछें।"
          : "जाँचे गए संकेतों में कोई ज्ञात खतरा नहीं मिला, फिर भी प्रेषक की सीधी पुष्टि करें।";

  const recommendedAction =
    finalRiskLevel === "HIGH"
      ? "Do not enter OTPs, passwords, or banking details. Do not make the payment. Call your bank's official helpline or 1930 if money was shared."
      : finalRiskLevel === "MODERATE"
        ? "Do not tap unverified links. Ask a trusted family member via 'Help Me Verify' or call the organization's official saved number."
        : finalRiskLevel === "UNKNOWN"
          ? "Do not proceed blindly. Verify the website domain or recipient directly with a trusted family guardian."
          : "Verify the payee name on your banking app before confirming any transaction.";

  const recommendedActionHi =
    finalRiskLevel === "HIGH"
      ? "OTP, पासवर्ड या बैंक विवरण न डालें और भुगतान न करें। यदि पैसे कट गए हों तो बैंक की आधिकारिक हेल्पलाइन या 1930 पर कॉल करें।"
      : finalRiskLevel === "MODERATE"
        ? "असत्यापित लिंक न खोलें। परिवार के सदस्य से 'Help Me Verify' पूछें या आधिकारिक नंबर पर कॉल करें।"
        : finalRiskLevel === "UNKNOWN"
          ? "बिना पुष्टि किए आगे न बढ़ें। परिवार के गार्जियन से वेबसाइट या प्राप्तकर्ता की जाँच करवाएँ।"
          : "लेनदेन की पुष्टि से पहले अपने बैंकिंग ऐप पर प्राप्तकर्ता का नाम अवश्य जाँचें।";

  return {
    finalRiskLevel,
    headline,
    headlineHi,
    primaryAiAnalysis: params.primaryAi,
    independentAiAnalysis: params.independentAi,
    aiDisagreement,
    reconciliationNote,
    websiteInvestigations: params.websites,
    recipientVerification: params.recipient,
    confirmedIndicators: [...new Set(confirmedIndicators)],
    suspiciousIndicators: [...new Set(suspiciousIndicators)],
    unverifiedClaims: [...new Set(unverifiedClaims)],
    missingInformation: [...new Set(missingInformation)],
    reasons,
    elderlyExplanation,
    elderlyExplanationHi,
    recommendedAction,
    recommendedActionHi,
    sources: [...sources],
    checkedAt,
    latencyMs,
  };
}

export async function runMultiLayerFraudAnalysis(params: {
  messageText: string;
  explicitUrl?: string | null;
  explicitUpiId?: string | null;
  explicitPayeeName?: string | null;
  allowLiveProbe?: boolean;
}): Promise<MultiLayerFraudReport> {
  const startedAt = Date.now();
  const messageText = String(params.messageText || "").trim();
  const deterministic = analyzeScamText(messageText);

  const urls = params.explicitUrl
    ? [...new Set([params.explicitUrl.trim(), ...extractUrlsFromText(messageText)])]
    : extractUrlsFromText(messageText);

  const recipient = await verifyRecipientCredibility({
    messageText,
    explicitUpiId: params.explicitUpiId,
    explicitPayeeName: params.explicitPayeeName,
  });

  const claimedBrand = recipient.claimedOrganizations[0]?.split(" ")[0] || null;

  const [websites, primaryAi] = await Promise.all([
    Promise.all(
      urls.slice(0, 3).map((u) =>
        investigateWebsiteLive(u, {
          allowNetworkProbe: Boolean(params.allowLiveProbe),
          claimedBrand,
        }).catch((err) => ({
          rawUrl: u,
          normalizedUrl: u,
          hostname: "",
          registrableDomain: "",
          subdomains: [],
          isShortener: false,
          isIpLiteral: false,
          lookalikeTarget: null,
          domainAgeDays: null,
          tlsValid: null,
          tlsIssuer: null,
          tlsValidTo: null,
          redirectChain: [],
          finalUrl: null,
          httpStatus: null,
          accessible: false,
          hasLoginForm: false,
          hasPaymentOrCredentialForm: false,
          claimedBrandMismatch: null,
          businessIdentityFound: null,
          confirmedThreats: [],
          suspiciousIndicators: [],
          unavailableChecks: [err instanceof Error ? err.message : "Invalid URL"],
          checks: [],
          checkedAt: Date.now(),
          latencyMs: 0,
        }))
      )
    ),
    runPrimaryAiPass(messageText),
  ]);

  const independentAi = await runIndependentAiPass(messageText, primaryAi);

  return reconcileMultiLayerAssessment({
    deterministic,
    websites,
    recipient,
    primaryAi,
    independentAi,
    checkedAt: Date.now(),
    latencyMs: Date.now() - startedAt,
  });
}
