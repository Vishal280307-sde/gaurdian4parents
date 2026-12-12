import { db } from "./db.ts";

export type RecipientVerificationStatus =
  | "VERIFIED_OFFICIAL_DIRECTORY"
  | "DISCREPANCY_DETECTED"
  | "UNVERIFIED_PROVIDER_UNAVAILABLE"
  | "NO_RECIPIENT_FOUND";

export interface RecipientCredibilityReport {
  upiIds: string[];
  claimedOrganizations: string[];
  phoneNumbers: string[];
  status: RecipientVerificationStatus;
  verifiedOrganizationMatch: string | null;
  discrepancies: string[];
  unverifiedNotes: string[];
  evidenceSource: string;
  verifiedAt: number;
}

const KNOWN_NPCI_PSP_HANDLES = new Set([
  "okaxis",
  "okicici",
  "oksbi",
  "okhdfcbank",
  "ybl",
  "ibl",
  "axl",
  "paytm",
  "upi",
  "sbi",
  "icici",
  "hdfcbank",
  "kotak",
  "axisbank",
  "apl",
  "fbl",
]);

const KNOWN_ORG_KEYWORDS: { pattern: RegExp; name: string }[] = [
  { pattern: /\b(sbi|state bank)\b/i, name: "State Bank of India (SBI)" },
  { pattern: /\b(hdfc)\b/i, name: "HDFC Bank" },
  { pattern: /\b(icici)\b/i, name: "ICICI Bank" },
  { pattern: /\b(axis)\b/i, name: "Axis Bank" },
  { pattern: /\b(kotak)\b/i, name: "Kotak Mahindra Bank" },
  { pattern: /\b(paytm)\b/i, name: "Paytm" },
  { pattern: /\b(phonepe)\b/i, name: "PhonePe" },
  { pattern: /\b(uidai|aadhaar)\b/i, name: "UIDAI / Aadhaar" },
  { pattern: /\b(income\s*tax|epfo|rbi|npci)\b/i, name: "Government / Regulator" },
];

export function extractPaymentEntities(text: string): {
  upiIds: string[];
  claimedOrganizations: string[];
  phoneNumbers: string[];
} {
  const raw = String(text || "");
  const upiMatches = raw.match(/\b[a-zA-Z0-9._-]{2,}@[a-zA-Z0-9]{2,}\b/g) || [];
  const upiIds = [...new Set(upiMatches.filter((u) => !u.includes(".")))];

  const phoneMatches = raw.match(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g) || [];
  const phoneNumbers = [...new Set(phoneMatches.map((p) => p.replace(/\s+/g, "")))];

  const claimedOrganizations: string[] = [];
  for (const org of KNOWN_ORG_KEYWORDS) {
    if (org.pattern.test(raw)) {
      claimedOrganizations.push(org.name);
    }
  }

  return {
    upiIds: upiIds.slice(0, 5),
    claimedOrganizations: [...new Set(claimedOrganizations)].slice(0, 5),
    phoneNumbers: phoneNumbers.slice(0, 5),
  };
}

export async function verifyRecipientCredibility(params: {
  messageText: string;
  explicitUpiId?: string | null;
  explicitPayeeName?: string | null;
}): Promise<RecipientCredibilityReport> {
  const verifiedAt = Date.now();
  const extracted = extractPaymentEntities(params.messageText);
  const upiIds = params.explicitUpiId
    ? [...new Set([params.explicitUpiId.trim(), ...extracted.upiIds])]
    : extracted.upiIds;

  const claimedOrganizations = [...extracted.claimedOrganizations];
  if (params.explicitPayeeName) {
    for (const org of KNOWN_ORG_KEYWORDS) {
      if (org.pattern.test(params.explicitPayeeName) && !claimedOrganizations.includes(org.name)) {
        claimedOrganizations.push(org.name);
      }
    }
  }

  if (upiIds.length === 0 && claimedOrganizations.length === 0 && extracted.phoneNumbers.length === 0) {
    return {
      upiIds: [],
      claimedOrganizations: [],
      phoneNumbers: [],
      status: "NO_RECIPIENT_FOUND",
      verifiedOrganizationMatch: null,
      discrepancies: [],
      unverifiedNotes: [],
      evidenceSource: "Guardian Entity & Bank Directory Verifier",
      verifiedAt,
    };
  }

  const discrepancies: string[] = [];
  const unverifiedNotes: string[] = [];
  let verifiedOrganizationMatch: string | null = null;

  for (const upi of upiIds) {
    const [localPart, pspHandle = ""] = upi.toLowerCase().split("@");
    if (!KNOWN_NPCI_PSP_HANDLES.has(pspHandle)) {
      discrepancies.push(`UPI handle '@${pspHandle}' is not in the standard recognized PSP handle list.`);
    }
    if (/(refund|cashback|kyc|claim|prize|lottery|helpdesk|support)/i.test(localPart)) {
      discrepancies.push(
        `UPI ID '${upi}' uses deceptive lure keywords ('refund/cashback/KYC/support') rather than an official bank merchant handle.`
      );
    }
    if (claimedOrganizations.length > 0 && !/(merchant|official|corp)/i.test(localPart)) {
      unverifiedNotes.push(
        `Claimed organisation (${claimedOrganizations.join(", ")}) cannot be confirmed as the legal owner of UPI ID '${upi}' without live NPCI/PSP name lookup.`
      );
    }
  }

  // Check official verified bank directory in DB for phone numbers if present
  if (extracted.phoneNumbers.length > 0) {
    try {
      const bankRows = (await db
        .prepare("SELECT bank_name, support_phone, fraud_phone FROM epp_bank_directory")
        .all()) as { bank_name: string; support_phone: string; fraud_phone?: string | null }[];

      for (const phone of extracted.phoneNumbers) {
        const digits = phone.replace(/\D/g, "").slice(-10);
        const match = bankRows.find(
          (b) =>
            (b.support_phone && b.support_phone.replace(/\D/g, "").includes(digits)) ||
            (b.fraud_phone && b.fraud_phone.replace(/\D/g, "").includes(digits))
        );
        if (match) {
          verifiedOrganizationMatch = match.bank_name;
        } else if (claimedOrganizations.length > 0) {
          discrepancies.push(
            `Phone number ${phone.slice(0, 3)}••••${phone.slice(-2)} does not match any verified helpline in Guardian's official bank directory for ${claimedOrganizations[0]}.`
          );
        }
      }
    } catch {
      unverifiedNotes.push("Official bank directory lookup unavailable.");
    }
  }

  if (upiIds.length > 0 && discrepancies.length === 0) {
    unverifiedNotes.push(
      "Official NPCI/bank account-holder name lookup is not connected; never infer a recipient's legal identity from an unverified UPI ID."
    );
  }

  const status: RecipientVerificationStatus =
    discrepancies.length > 0
      ? "DISCREPANCY_DETECTED"
      : verifiedOrganizationMatch
        ? "VERIFIED_OFFICIAL_DIRECTORY"
        : "UNVERIFIED_PROVIDER_UNAVAILABLE";

  return {
    upiIds,
    claimedOrganizations,
    phoneNumbers: extracted.phoneNumbers,
    status,
    verifiedOrganizationMatch,
    discrepancies,
    unverifiedNotes,
    evidenceSource: "Guardian Official Bank Directory & NPCI Handle Registry",
    verifiedAt,
  };
}
