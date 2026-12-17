import crypto from "node:crypto";
import dns from "node:dns";
import net from "node:net";
import tls from "node:tls";
import { db } from "./db.ts";
import type { SourceCheckEntry } from "./cyberSafetyCheck.ts";
import {
  evaluateSuspicionScore,
  type RawEvidenceSignal,
  type SuspicionAssessment,
  type UnifiedRiskLevel,
} from "./suspicionScoring.ts";

export interface LinkIntelligenceResult {
  normalizedUrl: string;
  finalDestinationHost?: string | null;
  redirectCount?: number;
  tlsValid?: boolean | null;
  domainAgeDays?: number | null;
  domain: string;
  scheme: string;
  riskScore: number;
  riskLevel: UnifiedRiskLevel;
  signals: string[];
  isShortener: boolean;
  isIpLiteral: boolean;
  looksLikeImpersonation: boolean;
  summary: string;
  sourceChecks: SourceCheckEntry[];
  suspicionAssessment: SuspicionAssessment;
  rawSignals?: RawEvidenceSignal[];
}

const reputationCache = new Map<string, { flagged: boolean; source: string; detail: string; expiresAt: number }>();

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === "::1" || clean === "::" || clean.startsWith("fc") || clean.startsWith("fd") || clean.startsWith("fe80")) {
      return true;
    }
    if (clean.startsWith("::ffff:")) return isPrivateOrReservedIp(clean.slice(7));
    return false;
  }
  return true;
}

export async function assertPublicRoutableHost(hostname: string): Promise<void> {
  const host = hostname.trim().toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error(`Blocked internal/reserved host (${host}).`);
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) throw new Error(`Blocked private/reserved IP (${host}).`);
    return;
  }
  const records = await dns.promises.lookup(host, { all: true });
  if (!records.length) throw new Error(`No DNS records for ${host}.`);
  for (const r of records) {
    if (isPrivateOrReservedIp(r.address)) {
      throw new Error(`DNS resolved to private/reserved IP (${r.address}).`);
    }
  }
}

async function checkGoogleSafeBrowsing(url: string): Promise<{ available: boolean; flagged: boolean; detail: string }> {
  const apiKey = process.env.GOOGLE_SAFE_BROWSING_API_KEY?.trim();
  if (!apiKey) {
    return { available: false, flagged: false, detail: "Google Safe Browsing API key is not configured." };
  }
  const cached = reputationCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return { available: true, flagged: cached.flagged, detail: cached.detail };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client: { clientId: "guardian-for-parents", clientVersion: "2.0" },
        threatInfo: {
          threatTypes: ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE"],
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: [{ url }],
        },
      }),
    });
    if (!res.ok) return { available: false, flagged: false, detail: `Safe Browsing HTTP ${res.status}` };
    const data = (await res.json()) as { matches?: { threatType?: string }[] };
    const flagged = Boolean(data.matches && data.matches.length > 0);
    const detail = flagged
      ? `Google Safe Browsing matched: ${data.matches!.map((m) => m.threatType).join(", ")}`
      : "No match in Google Safe Browsing threat list.";
    reputationCache.set(url, { flagged, source: "Google Safe Browsing", detail, expiresAt: Date.now() + 10 * 60_000 });
    return { available: true, flagged, detail };
  } catch {
    return { available: false, flagged: false, detail: "Google Safe Browsing lookup timed out or failed." };
  } finally {
    clearTimeout(timer);
  }
}

async function inspectTlsSummary(hostname: string, port = 443): Promise<boolean | null> {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: hostname, port, servername: hostname, rejectUnauthorized: false, timeout: 3000 }, () => {
      const ok = Boolean(socket.authorized);
      socket.destroy();
      resolve(ok);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(null);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(null);
    });
  });
}

const SHORTENER_HOSTS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "rb.gy",
  "is.gd",
  "cutt.ly",
  "shorturl.at",
  "ow.ly",
  "tiny.cc",
]);

const SUSPICIOUS_TLDS = [".xyz", ".top", ".buzz", ".click", ".loan", ".work", ".gq", ".tk", ".ml", ".cf", ".club", ".online"];

const IMPERSONATION_BRANDS = [
  "sbi",
  "hdfc",
  "icici",
  "axis",
  "kotak",
  "paytm",
  "phonepe",
  "gpay",
  "bhim",
  "npci",
  "aadhaar",
  "uidai",
  "incometax",
  "epfo",
  "rbi",
  "bescom",
  "mahavitaran",
];

const OFFICIAL_DOMAINS = new Set([
  "onlinesbi.sbi",
  "sbi.co.in",
  "hdfcbank.com",
  "icicibank.com",
  "axisbank.com",
  "kotak.com",
  "paytm.com",
  "phonepe.com",
  "npci.org.in",
  "uidai.gov.in",
  "incometax.gov.in",
  "rbi.org.in",
  "cybercrime.gov.in",
]);

export function extractUrlsFromText(text: string): string[] {
  const matches = String(text || "").match(/https?:\/\/[^\s"'<>]+/gi) || [];
  return [...new Set(matches.map((m) => m.replace(/[),.;!?]+$/, "")))].slice(0, 10);
}

export async function analyzeUrlIntelligence(
  rawUrl: string,
  options?: { userId?: string; contextText?: string; allowNetworkProbe?: boolean }
): Promise<LinkIntelligenceResult> {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("URL is empty.");
  }

  const checkedAt = Date.now();
  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("Invalid URL format.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    const rawSignals: RawEvidenceSignal[] = [
      {
        code: "SUSPICIOUS_URL_PHISHING",
        evidence: `Unsupported or risky URI scheme (${parsed.protocol})`,
        evidenceHi: `असुरक्षित या गैर-वेब URI स्कीम (${parsed.protocol})`,
        evidenceKey: `url:scheme:${parsed.protocol}`,
        verified: true,
        sourceName: "Static URL & Domain Inspector",
      },
      {
        code: "DECEPTIVE_PAYMENT_REQUEST",
        evidence: "Non-web URI attempts to launch local app handlers directly",
        evidenceHi: "गैर-वेब लिंक सीधे ऐप हैंडलर खोलने का प्रयास कर रहा है",
        evidenceKey: `url:nonweb:${parsed.protocol}`,
        verified: true,
        sourceName: "Static URL & Domain Inspector",
      },
    ];
    const sourceChecks: SourceCheckEntry[] = [
      {
        sourceName: "Static URL & Domain Inspector",
        sourceNameHi: "स्थैतिक URL और डोमेन निरीक्षक",
        informationChecked: "URI scheme and host classification (no external fetch executed)",
        verificationStatus: "HIGH RISK",
        result: `Blocked non-web scheme (${parsed.protocol})`,
        resultHi: `गैर-वेब स्कीम (${parsed.protocol}) को असुरक्षित चिह्नित किया गया`,
        lastCheckedAt: checkedAt,
        limitations: "Static analysis only — URL was NOT opened or executed.",
        limitationsHi: "केवल स्थैतिक जांच — लिंक को खोला या चलाया नहीं गया है।",
      },
    ];
    const suspicionAssessment = evaluateSuspicionScore({
      category: "Website and URL Analysis",
      maskedIdentifier: trimmed.slice(0, 80),
      rawSignals,
      sourceChecks,
      requiresManualVerification: true,
      evaluatedAt: checkedAt,
    });
    return {
      normalizedUrl: trimmed.slice(0, 200),
      domain: "non-web-scheme",
      scheme: parsed.protocol,
      riskScore: suspicionAssessment.score,
      riskLevel: suspicionAssessment.riskLevel,
      signals: [`Unsupported or risky URI scheme (${parsed.protocol})`],
      isShortener: false,
      isIpLiteral: false,
      looksLikeImpersonation: false,
      summary: "Non-web link scheme detected. Do not open unverified app launch links.",
      sourceChecks,
      suspicionAssessment,
      rawSignals,
    };
  }

  const domain = parsed.hostname.toLowerCase();
  const signals: string[] = [];
  const rawSignals: RawEvidenceSignal[] = [];

  if (parsed.protocol === "http:") {
    signals.push("Unencrypted HTTP connection (not HTTPS)");
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: "Unencrypted HTTP connection (not HTTPS)",
      evidenceHi: "असुरक्षित HTTP कनेक्शन (HTTPS एन्क्रिप्शन नहीं)",
      evidenceKey: `url:http:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(domain) || domain.startsWith("[");
  if (isIpLiteral) {
    signals.push("Uses raw IP address instead of verified domain name");
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: "Uses raw IP address instead of a verified domain name",
      evidenceHi: "सत्यापित डोमेन नाम के बजाय सीधे IP पते का उपयोग",
      evidenceKey: `url:ip:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  const isShortener = SHORTENER_HOSTS.has(domain);
  if (isShortener) {
    signals.push("Shortened URL hides final destination");
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: `URL shortener (${domain}) conceals the real destination`,
      evidenceHi: `शॉर्टनर URL (${domain}) असली वेबसाइट को छुपाता है`,
      evidenceKey: `url:shortener:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  if (domain.includes("xn--") || /[^\x00-\x7F]/.test(domain)) {
    signals.push("Punycode / homograph lookalike domain characters detected");
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: "Punycode or non-ASCII homograph lookalike domain characters detected",
      evidenceHi: "नकली दिखने वाले प्यूनीकोड या गैर-ASCII डोमेन अक्षर मिले",
      evidenceKey: `url:punycode:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") {
    signals.push(`Unusual network port (:${parsed.port})`);
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: `URL specifies unusual non-standard port :${parsed.port}`,
      evidenceHi: `URL में असामान्य पोर्ट :${parsed.port} का उपयोग किया गया है`,
      evidenceKey: `url:port:${domain}:${parsed.port}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  const hostParts = domain.split(".").filter(Boolean);
  if (hostParts.length >= 4 && !isIpLiteral) {
    signals.push(`Deep subdomain nesting (${domain})`);
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: `Deep subdomain nesting (${hostParts.length} labels) often used to mimic trusted brands`,
      evidenceHi: "भ्रामक उप-डोमेन स्तर मिले जिनका उपयोग नकली वेबसाइटों में होता है",
      evidenceKey: `url:subdomain:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  const suspiciousParams = ["redirect", "next", "url", "otp", "pin", "token", "kyc"].filter((k) =>
    parsed.searchParams.has(k)
  );
  if (suspiciousParams.length > 0) {
    signals.push(`Suspicious query parameter(s): ${suspiciousParams.join(", ")}`);
    rawSignals.push({
      code: "DECEPTIVE_PAYMENT_REQUEST",
      evidence: `Suspicious URL query parameter(s) detected: ${suspiciousParams.join(", ")}`,
      evidenceHi: `URL में संदिग्ध क्वेरी पैरामीटर मिले: ${suspiciousParams.join(", ")}`,
      evidenceKey: `url:qparams:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  if (SUSPICIOUS_TLDS.some((tld) => domain.endsWith(tld))) {
    signals.push("High-risk disposable top-level domain");
    rawSignals.push({
      code: "SUSPICIOUS_URL_PHISHING",
      evidence: `Disposable or high-risk top-level domain on ${domain}`,
      evidenceHi: `${domain} पर उच्च जोखिम वाला डिस्पोज़ेबल डोमेन एक्सटेंशन`,
      evidenceKey: `url:tld:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  const isOfficial = OFFICIAL_DOMAINS.has(domain) || domain.endsWith(".gov.in") || domain.endsWith(".nic.in");
  let looksLikeImpersonation = false;
  if (!isOfficial) {
    const matchedBrand = IMPERSONATION_BRANDS.find((b) => domain.includes(b) || parsed.pathname.toLowerCase().includes(b));
    if (matchedBrand) {
      looksLikeImpersonation = true;
      const msg = `Mentions '${matchedBrand.toUpperCase()}' outside an official bank or government domain`;
      signals.push(msg);
      rawSignals.push({
        code: "UNVERIFIED_IDENTITY_MISMATCH",
        evidence: msg,
        evidenceHi: `आधिकारिक बैंक/सरकारी डोमेन के बाहर '${matchedBrand.toUpperCase()}' नाम का उपयोग`,
        evidenceKey: `url:impersonation:${domain}:${matchedBrand}`,
        verified: true,
        sourceName: "Static URL & Domain Inspector",
      });
    }
  }

  const fullLower = `${domain}${parsed.pathname}${parsed.search}`.toLowerCase();
  if (/(kyc|verify|update-pan|unlock|refund|reward|apk|download|claim)/.test(fullLower)) {
    const msg = "URL path contains credential, refund, or APK download lure keywords";
    signals.push(msg);
    rawSignals.push({
      code: "DECEPTIVE_PAYMENT_REQUEST",
      evidence: msg,
      evidenceHi: "URL में KYC, रिफंड या APK डाउनलोड जैसे जाल शब्द मौजूद हैं",
      evidenceKey: `url:lure:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  if (/\.apk(\?|$)/i.test(parsed.pathname)) {
    const msg = "Direct Android APK download link";
    signals.push(msg);
    rawSignals.push({
      code: "MALICIOUS_QR_DESTINATION",
      evidence: msg,
      evidenceHi: "सीधा Android APK डाउनलोड लिंक (उच्च खतरा)",
      evidenceKey: `url:apk:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  if (options?.contextText && /(urgent|block|suspend|kyc|otp|pin)/i.test(options.contextText)) {
    const msg = "Accompanying message uses urgency or account-block pressure";
    signals.push(msg);
    rawSignals.push({
      code: "DECEPTIVE_PAYMENT_REQUEST",
      evidence: msg,
      evidenceHi: "संदेश में खाते के बंद होने या तुरंत कार्रवाई का दबाव है",
      evidenceKey: `url:urgency:${domain}`,
      verified: true,
      sourceName: "Static URL & Domain Inspector",
    });
  }

  let familyCacheFlagged = false;
  let familyTrusted = false;
  let familyReportCount = 0;
  if (options?.userId) {
    const domainHash = crypto.createHash("sha256").update(domain).digest("hex");
    const intel = (await db
      .prepare("SELECT reputation_label, report_count FROM gsi_threat_intel WHERE user_id = ? AND indicator_hash = ? LIMIT 1")
      .get(options.userId, domainHash)) as { reputation_label: string; report_count: number } | undefined;
    if (intel?.reputation_label === "trusted") {
      familyTrusted = true;
    }
    if (intel?.reputation_label === "malicious" || (intel && intel.report_count > 0)) {
      familyCacheFlagged = true;
      familyReportCount = Math.max(1, Number(intel.report_count || 1));
      signals.push("Previously flagged by your family protection hub");
      rawSignals.push({
        code: "VERIFIED_FRAUD_MATCH",
        evidence: "Domain matched a confirmed malicious report in your family threat intelligence cache",
        evidenceHi: "यह डोमेन आपके परिवार सुरक्षा कैश में पहले से दर्ज धोखाधड़ी रिपोर्ट से मेल खाता है",
        evidenceKey: `intel:${domainHash}`,
        verified: true,
        sourceName: "Guardian Family Threat Cache",
      });
      if (familyReportCount >= 2) {
        rawSignals.push({
          code: "MULTIPLE_INDEPENDENT_REPORTS",
          evidence: `Multiple independent reports recorded (${familyReportCount} reports)`,
          evidenceHi: `कई स्वतंत्र रिपोर्ट दर्ज हैं (${familyReportCount} रिपोर्ट)`,
          evidenceKey: `intel-multi:${domainHash}`,
          verified: true,
          sourceName: "Guardian Family Threat Cache",
          reportKeys: Array.from({ length: familyReportCount }, (_, idx) => `${domainHash}:rep:${idx}`),
        });
      }
    }
  }

  // Optional SSRF-safe live probe + Safe Browsing lookup
  const safeBrowsing = await checkGoogleSafeBrowsing(parsed.toString());
  if (safeBrowsing.available && safeBrowsing.flagged) {
    signals.push(safeBrowsing.detail);
    rawSignals.push({
      code: "VERIFIED_FRAUD_MATCH",
      evidence: safeBrowsing.detail,
      evidenceHi: "Google Safe Browsing द्वारा दुर्भावनापूर्ण URL के रूप में चिह्नित",
      evidenceKey: `gsb:${domain}`,
      verified: true,
      sourceName: "Google Safe Browsing",
    });
  }

  let finalDestinationHost: string | null = null;
  let redirectCount = 0;
  let tlsValid: boolean | null = null;
  let probeNote = "Static inspection only — URL was NOT opened, downloaded, or executed.";

  if (options?.allowNetworkProbe) {
    try {
      await assertPublicRoutableHost(domain);
      if (parsed.protocol === "https:") {
        tlsValid = await inspectTlsSummary(domain, Number(parsed.port) || 443);
        if (tlsValid === false) {
          signals.push("SSL/TLS certificate failed validation");
          rawSignals.push({
            code: "SUSPICIOUS_URL_PHISHING",
            evidence: "SSL/TLS certificate chain or hostname validation failed",
            evidenceHi: "SSL/TLS प्रमाणपत्र सत्यापन विफल रहा",
            evidenceKey: `url:tls-invalid:${domain}`,
            verified: true,
            sourceName: "Isolated TLS Inspector",
          });
        }
      }
      let current = parsed.toString();
      for (let hop = 0; hop < 3; hop += 1) {
        const curParsed = new URL(current);
        await assertPublicRoutableHost(curParsed.hostname);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
          const resp = await fetch(current, { method: "HEAD", redirect: "manual", signal: controller.signal });
          if (resp.status >= 300 && resp.status < 400) {
            const loc = resp.headers.get("location");
            if (!loc) break;
            current = new URL(loc, current).toString();
            redirectCount += 1;
            continue;
          }
          finalDestinationHost = curParsed.hostname.toLowerCase();
          break;
        } finally {
          clearTimeout(timer);
        }
      }
      probeNote = `Isolated SSRF-safe probe completed (${redirectCount} redirect(s), TLS=${tlsValid === null ? "n/a" : tlsValid}).`;
    } catch (err) {
      probeNote = `Isolated probe blocked or unavailable: ${err instanceof Error ? err.message : "network error"}`;
    }
  }

  const prelimCount = rawSignals.length;
  const sourceChecks: SourceCheckEntry[] = [
    {
      sourceName: "Static URL & Domain Inspector",
      sourceNameHi: "स्थैतिक URL और डोमेन निरीक्षक",
      informationChecked: "Protocol encryption, punycode, shorteners, disposable TLDs, ports, and bank/gov impersonation",
      verificationStatus:
        looksLikeImpersonation || isIpLiteral || /\.apk(\?|$)/i.test(parsed.pathname)
          ? "HIGH RISK"
          : prelimCount > 0
            ? "CAUTION"
            : isOfficial
              ? "NO KNOWN THREAT DETECTED"
              : "MANUAL VERIFICATION REQUIRED",
      result:
        signals.length > 0
          ? `${signals.length} phishing indicator(s) triggered on ${domain}`
          : `No structural phishing flags matched on ${domain}`,
      resultHi:
        signals.length > 0
          ? `${domain} पर ${signals.length} फ़िशिंग संकेत मिले`
          : `${domain} की संरचना में कोई स्पष्ट फ़िशिंग संकेत नहीं मिला`,
      lastCheckedAt: checkedAt,
      limitations: probeNote,
      limitationsHi: "URL को उपयोगकर्ता के ब्राउज़र में खोला या चलाया नहीं गया है।",
    },
    {
      sourceName: "Guardian Family Threat Cache",
      sourceNameHi: "गार्जियन परिवार थ्रेट कैश",
      informationChecked: "SHA-256 domain hash against previously flagged family links",
      verificationStatus: familyCacheFlagged ? "HIGH RISK" : "NO KNOWN THREAT DETECTED",
      result: familyCacheFlagged
        ? `Previously reported as suspicious in this family's threat history (${familyReportCount} report(s))`
        : "Not present in this family's prior flagged domains",
      resultHi: familyCacheFlagged
        ? `इस परिवार के थ्रेट इतिहास में संदिग्ध दर्ज (${familyReportCount} रिपोर्ट)`
        : "इस परिवार के पहले से चिह्नित डोमेन रिकॉर्ड में मौजूद नहीं है",
      lastCheckedAt: checkedAt,
      limitations: "Scoped only to reports recorded within this family workspace.",
      limitationsHi: "केवल इस परिवार के कार्यक्षेत्र में दर्ज रिपोर्ट तक सीमित।",
    },
    {
      sourceName: "External Real-Time URL Threat Feed",
      sourceNameHi: "बाहरी रीयल-टाइम URL थ्रेट फ़ीड",
      informationChecked: "Google Safe Browsing threat feed",
      verificationStatus: safeBrowsing.available
        ? safeBrowsing.flagged
          ? "HIGH RISK"
          : "NO KNOWN THREAT DETECTED"
        : "SOURCE UNAVAILABLE",
      result: safeBrowsing.detail,
      resultHi: safeBrowsing.available
        ? safeBrowsing.detail
        : "इस वातावरण में लाइव बाहरी डोमेन प्रतिष्ठा फ़ीड कनेक्ट नहीं है",
      lastCheckedAt: checkedAt,
      limitations: "Visit official bank/government portals directly via bookmarks instead of unfamiliar links.",
      limitationsHi: "अनजान लिंक के बजाय अपने बुकमार्क या आधिकारिक ऐप से बैंक/सरकारी पोर्टल खोलें।",
    },
  ];

  const suspicionAssessment = evaluateSuspicionScore({
    category: "Website and URL Analysis",
    maskedIdentifier: parsed.hostname.toLowerCase(),
    rawSignals,
    sourceChecks,
    markedTrustedLocally: familyTrusted,
    requiresManualVerification: !isOfficial,
    evaluatedAt: checkedAt,
  });

  const riskLevel = suspicionAssessment.riskLevel;
  let summary = "No obvious phishing traits found in domain structure, though verify sender identity before logging in.";
  if (riskLevel === "HIGH") {
    summary = "High phishing risk. Do not tap this link or enter bank/UPI/OTP details.";
  } else if (riskLevel === "MODERATE") {
    summary = "Moderate risk — caution advised. Confirm with your guardian or visit the official website directly.";
  }

  return {
    normalizedUrl: parsed.toString().slice(0, 320),
    finalDestinationHost,
    redirectCount,
    tlsValid,
    domainAgeDays: null,
    domain,
    scheme: parsed.protocol,
    riskScore: suspicionAssessment.score,
    riskLevel,
    signals,
    isShortener,
    isIpLiteral,
    looksLikeImpersonation,
    summary,
    sourceChecks,
    suspicionAssessment,
    rawSignals,
  };
}
