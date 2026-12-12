import dns from "node:dns";
import net from "node:net";
import tls from "node:tls";

export interface WebsiteCheckRecord {
  checkName: string;
  source: string;
  outcome: "pass" | "warning" | "fail" | "unavailable";
  detail: string;
  timestamp: number;
}

export interface LiveWebsiteInvestigation {
  rawUrl: string;
  normalizedUrl: string;
  hostname: string;
  registrableDomain: string;
  subdomains: string[];
  isShortener: boolean;
  isIpLiteral: boolean;
  lookalikeTarget: string | null;
  domainAgeDays: number | null;
  tlsValid: boolean | null;
  tlsIssuer: string | null;
  tlsValidTo: string | null;
  redirectChain: string[];
  finalUrl: string | null;
  httpStatus: number | null;
  accessible: boolean;
  hasLoginForm: boolean;
  hasPaymentOrCredentialForm: boolean;
  claimedBrandMismatch: string | null;
  businessIdentityFound: string | null;
  confirmedThreats: string[];
  suspiciousIndicators: string[];
  unavailableChecks: string[];
  checks: WebsiteCheckRecord[];
  checkedAt: number;
  latencyMs: number;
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

const SUSPICIOUS_TLDS = new Set([
  ".xyz",
  ".top",
  ".buzz",
  ".click",
  ".loan",
  ".work",
  ".gq",
  ".tk",
  ".ml",
  ".cf",
  ".club",
  ".online",
]);

const OFFICIAL_BRAND_DOMAINS: Record<string, string[]> = {
  sbi: ["sbi.co.in", "onlinesbi.sbi"],
  hdfc: ["hdfcbank.com"],
  icici: ["icicibank.com"],
  axis: ["axisbank.com"],
  kotak: ["kotak.com"],
  paytm: ["paytm.com"],
  phonepe: ["phonepe.com"],
  npci: ["npci.org.in"],
  uidai: ["uidai.gov.in"],
  aadhaar: ["uidai.gov.in"],
  incometax: ["incometax.gov.in"],
  rbi: ["rbi.org.in"],
  epfo: ["epfindia.gov.in"],
};

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const parts = clean.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast/reserved
    return false;
  }

  if (net.isIPv6(clean)) {
    if (clean === "::1" || clean === "::") return true;
    if (clean.startsWith("fc") || clean.startsWith("fd")) return true; // unique local
    if (clean.startsWith("fe80")) return true; // link-local
    if (clean.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(clean.slice(7));
    }
    return false;
  }

  return true;
}

export function extractRegistrableDomain(hostname: string): {
  registrableDomain: string;
  subdomains: string[];
} {
  const host = hostname.toLowerCase().replace(/\.+$/, "");
  if (net.isIP(host)) {
    return { registrableDomain: host, subdomains: [] };
  }
  const parts = host.split(".").filter(Boolean);
  if (parts.length <= 2) {
    return { registrableDomain: host, subdomains: [] };
  }
  const lastTwo = parts.slice(-2).join(".");
  const multiPartTlds = new Set(["co.in", "org.in", "gov.in", "net.in", "ac.in", "co.uk", "org.uk"]);
  const regCount = multiPartTlds.has(lastTwo) && parts.length >= 3 ? 3 : 2;
  return {
    registrableDomain: parts.slice(-regCount).join("."),
    subdomains: parts.slice(0, parts.length - regCount),
  };
}

function detectLookalikeBrand(hostname: string, registrableDomain: string): string | null {
  const host = hostname.toLowerCase();
  for (const [brand, officialList] of Object.entries(OFFICIAL_BRAND_DOMAINS)) {
    if (officialList.includes(registrableDomain)) return null;
    if (host.includes(brand)) {
      return brand.toUpperCase();
    }
  }
  return null;
}

export async function assertPublicRoutableHost(hostname: string): Promise<string[]> {
  const host = hostname.trim().toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error(`Blocked internal/reserved hostname (${host}).`);
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(`Blocked private or reserved IP address (${host}).`);
    }
    return [host];
  }

  const records = await dns.promises.lookup(host, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`DNS resolution returned no addresses for ${host}.`);
  }
  const ips = records.map((r) => r.address);
  for (const ip of ips) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error(`DNS resolved to private/reserved IP (${ip}); blocked by SSRF protection.`);
    }
  }
  return ips;
}

async function inspectTls(hostname: string, port = 443): Promise<{
  valid: boolean;
  issuer: string | null;
  validTo: string | null;
}> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: false,
        timeout: 3500,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate();
          const authorized = socket.authorized;
          socket.destroy();
          const issuer =
            cert?.issuer && typeof cert.issuer === "object"
              ? String(cert.issuer.O || cert.issuer.CN || "Unknown CA")
              : null;
          resolve({
            valid: Boolean(authorized),
            issuer,
            validTo: cert?.valid_to ? String(cert.valid_to) : null,
          });
        } catch (err) {
          socket.destroy();
          reject(err);
        }
      }
    );
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error("TLS inspection timed out"));
    });
    socket.on("error", (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

async function checkRdapAge(registrableDomain: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(registrableDomain)}`, {
      signal: controller.signal,
      headers: { Accept: "application/rdap+json, application/json" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      events?: { eventAction?: string; eventDate?: string }[];
    };
    const regEvent = (data.events || []).find(
      (e) => e.eventAction === "registration" && e.eventDate
    );
    if (!regEvent?.eventDate) return null;
    const createdMs = Date.parse(regEvent.eventDate);
    if (Number.isNaN(createdMs)) return null;
    return Math.max(0, Math.floor((Date.now() - createdMs) / (24 * 60 * 60 * 1000)));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function investigateWebsiteLive(
  rawUrl: string,
  options?: { allowNetworkProbe?: boolean; claimedBrand?: string | null }
): Promise<LiveWebsiteInvestigation> {
  const startedAt = Date.now();
  const trimmed = String(rawUrl || "").trim();
  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(candidate);
  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error(`Unsupported scheme: ${parsed.protocol}`);
  }

  const hostname = parsed.hostname.toLowerCase();
  const isIpLiteral = net.isIP(hostname) !== 0;
  const { registrableDomain, subdomains } = extractRegistrableDomain(hostname);
  const isShortener = SHORTENER_HOSTS.has(hostname) || SHORTENER_HOSTS.has(registrableDomain);
  const lookalikeTarget = detectLookalikeBrand(hostname, registrableDomain);

  const confirmedThreats: string[] = [];
  const suspiciousIndicators: string[] = [];
  const unavailableChecks: string[] = [];
  const checks: WebsiteCheckRecord[] = [];

  if (parsed.protocol === "http:") {
    suspiciousIndicators.push("Website uses unencrypted HTTP instead of HTTPS.");
  }
  if (isIpLiteral) {
    confirmedThreats.push("URL uses a raw IP address instead of a registered domain.");
  }
  if (isShortener) {
    suspiciousIndicators.push(`URL uses link shortener (${registrableDomain}) hiding final destination.`);
  }
  if (lookalikeTarget) {
    confirmedThreats.push(
      `Domain '${registrableDomain}' references '${lookalikeTarget}' but is not an official ${lookalikeTarget} domain.`
    );
  }
  if ([...SUSPICIOUS_TLDS].some((tld) => registrableDomain.endsWith(tld))) {
    suspiciousIndicators.push(`High-abuse top-level domain detected on ${registrableDomain}.`);
  }
  if (subdomains.length >= 2) {
    suspiciousIndicators.push(`Deep subdomain nesting (${subdomains.join(".")}) often used in phishing.`);
  }

  checks.push({
    checkName: "Static URL & Lookalike Domain Check",
    source: "Guardian Static URL Inspector",
    outcome: confirmedThreats.length > 0 ? "fail" : suspiciousIndicators.length > 0 ? "warning" : "pass",
    detail:
      confirmedThreats[0] ||
      suspiciousIndicators[0] ||
      `Parsed ${registrableDomain} with no static lookalike pattern.`,
    timestamp: Date.now(),
  });

  const redirectChain: string[] = [parsed.toString()];
  let finalUrl: string | null = null;
  let httpStatus: number | null = null;
  let accessible = false;
  let tlsValid: boolean | null = null;
  let tlsIssuer: string | null = null;
  let tlsValidTo: string | null = null;
  let domainAgeDays: number | null = null;
  let hasLoginForm = false;
  let hasPaymentOrCredentialForm = false;
  let claimedBrandMismatch: string | null = null;
  let businessIdentityFound: string | null = null;

  if (!options?.allowNetworkProbe) {
    unavailableChecks.push("Live DNS, TLS, RDAP domain age, and isolated HTTP content probe not enabled.");
    checks.push({
      checkName: "Live Website & Network Probe",
      source: "Isolated Backend Scanner",
      outcome: "unavailable",
      detail: "Network probing was not requested for this scan.",
      timestamp: Date.now(),
    });
  } else {
    // 1. SSRF / DNS check
    try {
      await assertPublicRoutableHost(hostname);
      checks.push({
        checkName: "DNS & SSRF Boundary Check",
        source: "Node DNS Resolver",
        outcome: "pass",
        detail: `${hostname} resolved to public routable IP(s).`,
        timestamp: Date.now(),
      });

      // 2. TLS inspection if HTTPS
      if (parsed.protocol === "https:") {
        try {
          const tlsInfo = await inspectTls(hostname, Number(parsed.port) || 443);
          tlsValid = tlsInfo.valid;
          tlsIssuer = tlsInfo.issuer;
          tlsValidTo = tlsInfo.validTo;
          if (!tlsInfo.valid) {
            confirmedThreats.push("TLS/SSL certificate failed chain or hostname validation.");
          }
          checks.push({
            checkName: "SSL/TLS Certificate Inspection",
            source: "Node TLS Inspector",
            outcome: tlsInfo.valid ? "pass" : "fail",
            detail: `Issuer: ${tlsInfo.issuer || "Unknown"}; Valid: ${tlsInfo.valid}`,
            timestamp: Date.now(),
          });
        } catch {
          unavailableChecks.push("SSL/TLS certificate inspection timed out or failed.");
          checks.push({
            checkName: "SSL/TLS Certificate Inspection",
            source: "Node TLS Inspector",
            outcome: "unavailable",
            detail: "Could not complete TLS handshake.",
            timestamp: Date.now(),
          });
        }
      }

      // 3. RDAP domain age
      if (!isIpLiteral) {
        domainAgeDays = await checkRdapAge(registrableDomain);
        if (domainAgeDays === null) {
          unavailableChecks.push("Domain registration age (RDAP) unavailable for this TLD.");
          checks.push({
            checkName: "Domain Registration Age",
            source: "RDAP Public Registry",
            outcome: "unavailable",
            detail: "RDAP record unavailable or timed out.",
            timestamp: Date.now(),
          });
        } else {
          if (domainAgeDays < 30) {
            suspiciousIndicators.push(`Newly registered domain (${domainAgeDays} days old).`);
          }
          checks.push({
            checkName: "Domain Registration Age",
            source: "RDAP Public Registry",
            outcome: domainAgeDays < 30 ? "warning" : "pass",
            detail: `Domain registered ${domainAgeDays} days ago.`,
            timestamp: Date.now(),
          });
        }
      }

      // 4. Isolated HTTP fetch with manual redirect hopping + SSRF re-validation
      let currentUrl = parsed.toString();
      for (let hop = 0; hop < 4; hop += 1) {
        const hopParsed = new URL(currentUrl);
        await assertPublicRoutableHost(hopParsed.hostname);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const resp = await fetch(currentUrl, {
            method: "GET",
            redirect: "manual",
            signal: controller.signal,
            headers: {
              "User-Agent": "GuardianAI-SafetyScanner/2.0 (Isolated; No-Script)",
              Accept: "text/html,application/xhtml+xml,text/plain;q=0.8",
            },
          });
          httpStatus = resp.status;
          if (resp.status >= 300 && resp.status < 400) {
            const loc = resp.headers.get("location");
            if (!loc) break;
            const nextUrl = new URL(loc, currentUrl).toString();
            redirectChain.push(nextUrl);
            currentUrl = nextUrl;
            continue;
          }

          accessible = resp.ok;
          finalUrl = currentUrl;
          const contentType = (resp.headers.get("content-type") || "").toLowerCase();
          if (contentType.includes("text/html") || contentType.includes("text/plain")) {
            const rawBody = await resp.text();
            const snippet = rawBody.slice(0, 128 * 1024);
            const lower = snippet.toLowerCase();

            hasLoginForm = /<form[\s\S]*?(type=["']?password["']?|login|sign\s*in)/i.test(snippet);
            hasPaymentOrCredentialForm =
              /(enter\s*(otp|pin|cvv|mpin|card\s*number)|upi\s*pin|kyc\s*update)/i.test(lower);

            if (hasPaymentOrCredentialForm) {
              confirmedThreats.push(
                "Website content requests sensitive credentials (OTP, PIN, CVV, or KYC update)."
              );
            } else if (hasLoginForm && (lookalikeTarget || (domainAgeDays !== null && domainAgeDays < 45))) {
              confirmedThreats.push(
                "Login form hosted on a lookalike or newly registered domain."
              );
            }

            if (options?.claimedBrand) {
              const brandLower = options.claimedBrand.toLowerCase();
              const officialList = OFFICIAL_BRAND_DOMAINS[brandLower] || [];
              const finalHost = extractRegistrableDomain(new URL(currentUrl).hostname).registrableDomain;
              if (officialList.length > 0 && !officialList.includes(finalHost)) {
                claimedBrandMismatch = `Message claims '${options.claimedBrand}', but website resolves to '${finalHost}'.`;
                confirmedThreats.push(claimedBrandMismatch);
              }
            }

            const titleMatch = /<title[^>]*>([^<]{2,120})<\/title>/i.exec(snippet);
            if (titleMatch) {
              businessIdentityFound = titleMatch[1].replace(/\s+/g, " ").trim();
            }
          }
          break;
        } finally {
          clearTimeout(timer);
        }
      }

      checks.push({
        checkName: "Isolated HTTP Content & Redirect Check",
        source: "Isolated Backend Scanner",
        outcome: confirmedThreats.length > 0 ? "fail" : accessible ? "pass" : "warning",
        detail: accessible
          ? `HTTP ${httpStatus} (${redirectChain.length - 1} redirect(s)).`
          : `Website returned HTTP ${httpStatus ?? "unreachable"}.`,
        timestamp: Date.now(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Live website probe failed";
      unavailableChecks.push(`Website probe unavailable: ${msg}`);
      checks.push({
        checkName: "Isolated HTTP Content & Redirect Check",
        source: "Isolated Backend Scanner",
        outcome: "unavailable",
        detail: msg,
        timestamp: Date.now(),
      });
    }
  }

  return {
    rawUrl: trimmed,
    normalizedUrl: parsed.toString(),
    hostname,
    registrableDomain,
    subdomains,
    isShortener,
    isIpLiteral,
    lookalikeTarget,
    domainAgeDays,
    tlsValid,
    tlsIssuer,
    tlsValidTo,
    redirectChain,
    finalUrl,
    httpStatus,
    accessible,
    hasLoginForm,
    hasPaymentOrCredentialForm,
    claimedBrandMismatch,
    businessIdentityFound,
    confirmedThreats,
    suspiciousIndicators,
    unavailableChecks,
    checks,
    checkedAt: Date.now(),
    latencyMs: Date.now() - startedAt,
  };
}
