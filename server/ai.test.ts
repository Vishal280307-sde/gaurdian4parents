import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGeminiMultiTurnContents,
  buildGuardianContextBlock,
  chatWithGemini,
  DEFAULT_GEMINI_MODEL,
  detectVoiceNavigationIntent,
  extractGeminiResponseText,
  FALLBACK_MODELS,
  getActiveGeminiModel,
  GeminiServiceError,
  guardianSafetyAdvisorChat,
  mapGeminiError,
  normalizeVoiceLang,
  testGeminiConnection,
  transcribeAudioWithGemini,
  voiceAssist,
} from "./ai.ts";

test("1. normalizeVoiceLang accepts all seven languages, hinglish, and auto-detects from text", () => {
  assert.equal(normalizeVoiceLang("hinglish"), "hinglish");
  assert.equal(normalizeVoiceLang("hi"), "hi");
  assert.equal(normalizeVoiceLang("en"), "en");
  assert.equal(normalizeVoiceLang("bn"), "bn");
  assert.equal(normalizeVoiceLang("ml"), "ml");
  assert.equal(normalizeVoiceLang("kn"), "kn");
  assert.equal(normalizeVoiceLang("ta"), "ta");
  assert.equal(normalizeVoiceLang("te"), "te");
  assert.equal(normalizeVoiceLang("INVALID_CODE"), "en");
  assert.equal(normalizeVoiceLang(undefined), "en");

  // Script auto-detection when lang is undefined or 'en'
  assert.equal(normalizeVoiceLang(undefined, "ഇത് സുരക്ഷിതമാണോ?"), "ml");
  assert.equal(normalizeVoiceLang("en", "ಇದು ಸುರಕ್ಷಿತವೇ?"), "kn");
  assert.equal(normalizeVoiceLang("en", "இது பாதுகாப்பானதா?"), "ta");
  assert.equal(normalizeVoiceLang("en", "ఇది సురక్షితమేనా?"), "te");
  assert.equal(normalizeVoiceLang("en", "এটা কি নিরাপদ?"), "bn");
  assert.equal(normalizeVoiceLang("en", "क्या यह सुरक्षित है?"), "hi");
});

test("2. mapGeminiError cleanly converts raw @google/genai 503/429/auth/timeout/network failures", () => {
  const err503 = mapGeminiError(
    new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}')
  );
  assert.equal(err503.statusCode, 503);
  assert.equal(err503.code, "GEMINI_HIGH_DEMAND");
  assert.match(err503.message, /high demand/i);

  const err429 = mapGeminiError(
    new Error('{"error":{"code":429,"message":"Quota exceeded for quota metric","status":"RESOURCE_EXHAUSTED"}}')
  );
  assert.equal(err429.statusCode, 429);
  assert.equal(err429.code, "GEMINI_QUOTA_EXCEEDED");

  const errAuth = mapGeminiError(new Error("API_KEY_INVALID: key not valid"));
  assert.equal(errAuth.statusCode, 503);
  assert.equal(errAuth.code, "GEMINI_AUTH_ERROR");

  const errTimeout = mapGeminiError(new Error("Request timed out after 20000ms"));
  assert.equal(errTimeout.statusCode, 504);
  assert.equal(errTimeout.code, "GEMINI_TIMEOUT");

  const errNet = mapGeminiError(new Error("fetch failed: ECONNREFUSED"));
  assert.equal(errNet.statusCode, 502);
  assert.equal(errNet.code, "GEMINI_NETWORK_ERROR");

  const custom = new GeminiServiceError("Custom error", 422, "NO_SPEECH_DETECTED");
  assert.equal(mapGeminiError(custom), custom);

  const errModel = mapGeminiError(new Error("models/gemini-1.5-flash is not found"));
  assert.equal(errModel.statusCode, 503);
  assert.equal(errModel.code, "GEMINI_MODEL_UNAVAILABLE");
});

test("3. buildGuardianContextBlock redacts PII and embeds deterministic scan scores without fabricating fields", () => {
  const block = buildGuardianContextBlock(
    {
      activeSection: "QR & Scam Check",
      contextType: "QR Intelligence",
      score: 82,
      riskLevel: "HIGH",
      verificationStatus: "VERIFIED THREAT MATCH",
      summary: "QR asks refund@okaxis for 9876543210",
      signals: ["Collect request disguised as refund"],
      sourcesUnavailable: ["External Live UPI Registry"],
    },
    ["Urgency keyword detected"]
  );

  assert.match(block, /82\/100 \(HIGH\)/);
  assert.match(block, /QR Intelligence/);
  assert.match(block, /\[UPI_OR_EMAIL\]/);
  assert.match(block, /\[NUMBER\]/);
  assert.doesNotMatch(block, /9876543210/);
  assert.match(block, /External Live UPI Registry/);
});

test("4. detectVoiceNavigationIntent detects live_qr, emergency_call, cyber_check, calls_links, and awareness", () => {
  assert.equal(detectVoiceNavigationIntent("Open live QR scanner"), "live_qr");
  assert.equal(detectVoiceNavigationIntent("Open emergency bank call"), "emergency_call");
  assert.equal(detectVoiceNavigationIntent("Open Personal Cyber Safety Check"), "cyber_check");
  assert.equal(detectVoiceNavigationIntent("Open phone fraud call protection"), "calls_links");
  assert.equal(detectVoiceNavigationIntent("Open scam awareness guide"), "awareness");
  assert.equal(detectVoiceNavigationIntent("Is sharing OTP safe?"), null);
});

test("5. Guardian Advisor chatWithGemini & voiceAssist ground active context in EN, HI, and Hinglish", async () => {
  const chatRes = await chatWithGemini({
    history: [{ role: "user", text: "Hello" }],
    message: "Should I scan this QR for refund?",
    signals: ["Refund lure QR"],
    lang: "hinglish",
    provider: "guardian",
    guardianContext: {
      activeSection: "QR & Scam Check",
      contextType: "QR Intelligence",
      score: 75,
      riskLevel: "HIGH",
      signals: ["Refund lure QR"],
    },
  });

  assert.equal(chatRes.providerUsed, "guardian");
  assert.match(chatRes.text, /75\/100 \(HIGH\)/);
  assert.match(chatRes.text, /OTP|UPI PIN|1930/i);

  const navRes = await voiceAssist({
    transcript: "Open live QR scanner",
    voiceLang: "hinglish",
    provider: "guardian",
  });
  assert.equal(navRes.navigateTo, "live_qr");
  assert.equal(navRes.languageCode, "hinglish");
  assert.match(navRes.spokenReply, /Live Camera QR Scanner/i);

  const hiVoice = await voiceAssist({
    transcript: "क्या बैंक OTP मांग सकता है?",
    voiceLang: "hi",
    provider: "guardian",
  });
  assert.equal(hiVoice.navigateTo, null);
  assert.equal(hiVoice.languageCode, "hi");
  assert.match(hiVoice.reply, /OTP/);

  const directAdvice = guardianSafetyAdvisorChat({
    message: "Unknown link clicked",
    signals: ["Shortened URL"],
    lang: "en",
  });
  assert.match(directAdvice, /1930/);
});

test("6. transcribeAudioWithGemini rejects unsupported audio MIME types and empty payloads safely", async () => {
  await assert.rejects(
    () =>
      transcribeAudioWithGemini({
        base64Audio: "AAAA".repeat(20),
        mimeType: "text/plain",
        voiceLang: "en",
      }),
    (err: unknown) => err instanceof GeminiServiceError && err.statusCode === 400 && err.code === "UNSUPPORTED_AUDIO_MIME"
  );

  await assert.rejects(
    () =>
      transcribeAudioWithGemini({
        base64Audio: "tiny",
        mimeType: "audio/webm",
        voiceLang: "hinglish",
      }),
    (err: unknown) => err instanceof GeminiServiceError && err.statusCode === 400 && err.code === "EMPTY_AUDIO"
  );
});

test("7. provider=gemini surfaces explicit error when unconfigured instead of silent hardcoded fallback", async () => {
  await assert.rejects(
    () =>
      voiceAssist({
        transcript: "Should I click this lucky draw link?",
        voiceLang: "en",
        provider: "gemini",
      }),
    (err: unknown) => err instanceof GeminiServiceError && err.code === "GEMINI_KEY_MISSING"
  );

  await assert.rejects(
    () =>
      chatWithGemini({
        history: [],
        message: "Should I share OTP?",
        signals: [],
        lang: "en",
        provider: "gemini",
      }),
    (err: unknown) => err instanceof GeminiServiceError && err.code === "GEMINI_KEY_MISSING"
  );

  const explicitGuardian = await chatWithGemini({
    history: [],
    message: "Should I share OTP?",
    signals: [],
    lang: "en",
    provider: "guardian",
  });
  assert.equal(explicitGuardian.providerUsed, "guardian");
  assert.ok(explicitGuardian.text.length > 0);
});

test("8. Gemini model defaults to active 2.5/2.0 series with reliable fallbacks and test ping", async () => {
  assert.equal(DEFAULT_GEMINI_MODEL, "gemini-2.5-flash");
  assert.ok(FALLBACK_MODELS.includes("gemini-2.5-flash"));
  assert.ok(FALLBACK_MODELS.includes("gemini-2.0-flash"));
  assert.ok(getActiveGeminiModel().startsWith("gemini-"));

  const testPing = await testGeminiConnection("");
  assert.equal(testPing.ok, false);
  assert.equal(testPing.code, "GEMINI_KEY_MISSING");
});

test("9. buildGeminiMultiTurnContents preserves conversation roles and latest user query", () => {
  const contents = buildGeminiMultiTurnContents({
    history: [
      { role: "assistant", text: "Hello, how can I help?" },
      { role: "user", text: "I got a call from 9876543210 asking for KYC." },
      { role: "assistant", text: "That sounds like a KYC scam. Do not share OTP." },
    ],
    message: "What should I do if I already tapped their link?",
    contextBlock: "Active Section: Phone Fraud",
  });

  // Leading model greeting trimmed so contents starts with user turn
  assert.equal(contents[0].role, "user");
  assert.ok(contents[0].parts[0].text.includes("[NUMBER]"));
  assert.equal(contents[1].role, "model");
  assert.equal(contents[2].role, "user");
  assert.ok(contents[2].parts[0].text.includes("What should I do if I already tapped their link?"));
  assert.ok(contents[2].parts[0].text.includes("Active Section: Phone Fraud"));

  assert.equal(
    extractGeminiResponseText({
      candidates: [{ content: { parts: [{ text: "Disconnect internet " }, { text: "and call 1930." }] } }],
    }),
    "Disconnect internet and call 1930."
  );
});
