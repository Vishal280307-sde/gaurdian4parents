import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Globe,
  HelpCircle,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import type { LangCode } from "../types/guardian";

export interface MultiLayerFraudReportView {
  finalRiskLevel: "LOW" | "MODERATE" | "HIGH" | "UNKNOWN";
  headline: string;
  headlineHi: string;
  primaryAiAnalysis: {
    available: boolean;
    riskLevel: string;
    evidenceSummary: string;
    errorNote?: string;
  };
  independentAiAnalysis: {
    available: boolean;
    riskLevel: string;
    evidenceSummary: string;
    challengesOrContradictions?: string[];
    errorNote?: string;
  };
  aiDisagreement: boolean;
  reconciliationNote: string;
  websiteInvestigations: {
    normalizedUrl: string;
    registrableDomain: string;
    domainAgeDays: number | null;
    tlsValid: boolean | null;
    tlsIssuer: string | null;
    redirectChain: string[];
    accessible: boolean;
    hasLoginForm: boolean;
    hasPaymentOrCredentialForm: boolean;
    confirmedThreats: string[];
    suspiciousIndicators: string[];
    unavailableChecks: string[];
  }[];
  recipientVerification: {
    upiIds: string[];
    claimedOrganizations: string[];
    status: string;
    verifiedOrganizationMatch: string | null;
    discrepancies: string[];
    unverifiedNotes: string[];
    evidenceSource: string;
    verifiedAt: number;
  };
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

export const MultiLayerFraudReportCard: React.FC<{
  report: MultiLayerFraudReportView;
  lang: LangCode;
}> = ({ report, lang }) => {
  const badgeStyle =
    report.finalRiskLevel === "HIGH"
      ? "bg-[#D9535F]/20 text-[#E87575] border-[#E87575]/50"
      : report.finalRiskLevel === "MODERATE"
        ? "bg-[#C6A15B]/20 text-[#E6C98A] border-[#C6A15B]/50"
        : report.finalRiskLevel === "UNKNOWN"
          ? "bg-[#252A32] text-[#AEBBC9] border-[#AEBBC9]/40"
          : "bg-[#166B4D]/20 text-[#43C6A5] border-[#43C6A5]/50";

  const Icon =
    report.finalRiskLevel === "HIGH"
      ? ShieldAlert
      : report.finalRiskLevel === "MODERATE"
        ? AlertTriangle
        : report.finalRiskLevel === "UNKNOWN"
          ? HelpCircle
          : CheckCircle2;

  return (
    <div className="gm-glass-card rounded-2xl p-5 space-y-4 border border-[#C6A15B]/35">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Icon className="w-5 h-5 shrink-0 mt-0.5 text-[#E6C98A]" />
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[#F4F0E6]">
              {lang === "hi" ? report.headlineHi : report.headline}
            </h3>
            <p className="text-xs text-[#AEBBC9] mt-0.5">
              {lang === "hi" ? report.elderlyExplanationHi : report.elderlyExplanation}
            </p>
          </div>
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-bold border ${badgeStyle} shrink-0`}>
          {report.finalRiskLevel}
        </span>
      </div>

      {/* Reasons (Evidence-backed only) */}
      {report.reasons.length > 0 && (
        <div className="gm-glass-sub rounded-xl p-3.5 space-y-1.5">
          <p className="text-xs font-bold text-[#E6C98A]">
            {lang === "hi" ? "मुख्य कारण (साक्ष्य आधारित):" : "Reasons:"}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-xs text-[#F4F0E6]">
            {report.reasons.map((r, idx) => (
              <li key={idx}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Recommended Action */}
      <div className="rounded-xl bg-[#0B2825] border border-[#43C6A5]/35 p-3.5 text-xs text-[#F4F0E6]">
        <span className="font-bold text-[#43C6A5]">
          {lang === "hi" ? "सुझाया गया सुरक्षित कदम: " : "Recommended action: "}
        </span>
        <span>{lang === "hi" ? report.recommendedActionHi : report.recommendedAction}</span>
      </div>

      {/* Double AI Analysis */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="gm-glass-sub rounded-xl p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#E6C98A]">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              Engine A · Primary Detection
            </span>
            <span>{report.primaryAiAnalysis.available ? report.primaryAiAnalysis.riskLevel : "UNAVAILABLE"}</span>
          </div>
          <p className="text-xs text-[#AEBBC9]">{report.primaryAiAnalysis.evidenceSummary}</p>
        </div>

        <div className="gm-glass-sub rounded-xl p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#43C6A5]">
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5" />
              Engine B · Independent Verification
            </span>
            <span>{report.independentAiAnalysis.available ? report.independentAiAnalysis.riskLevel : "UNAVAILABLE"}</span>
          </div>
          <p className="text-xs text-[#AEBBC9]">{report.independentAiAnalysis.evidenceSummary}</p>
          {report.independentAiAnalysis.challengesOrContradictions &&
            report.independentAiAnalysis.challengesOrContradictions.length > 0 && (
              <p className="text-[11px] text-[#E6C98A] pt-1">
                Challenge: {report.independentAiAnalysis.challengesOrContradictions[0]}
              </p>
            )}
        </div>
      </div>

      {report.aiDisagreement && (
        <p className="text-[11px] font-medium text-[#E6C98A]">
          Reconciliation: {report.reconciliationNote}
        </p>
      )}

      {/* Website & Recipient Credibility */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="gm-glass-sub rounded-xl p-3.5 space-y-1.5 text-xs">
          <p className="font-bold text-[#F4F0E6] inline-flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#E6C98A]" />
            Website Credibility Report
          </p>
          {report.websiteInvestigations.length === 0 ? (
            <p className="text-[#AEBBC9]">No URL found in submitted message.</p>
          ) : (
            report.websiteInvestigations.map((site, i) => (
              <div key={i} className="space-y-1 text-[#AEBBC9]">
                <p className="font-mono text-[#F4F0E6] break-all">{site.registrableDomain || site.normalizedUrl}</p>
                <p>
                  TLS: {site.tlsValid === null ? "Unavailable" : site.tlsValid ? "Valid" : "Invalid"} · Age:{" "}
                  {site.domainAgeDays === null ? "Unavailable" : `${site.domainAgeDays}d`} · Redirects:{" "}
                  {Math.max(0, site.redirectChain.length - 1)}
                </p>
                {site.unavailableChecks.length > 0 && (
                  <p className="text-[11px] italic">{site.unavailableChecks[0]}</p>
                )}
              </div>
            ))
          )}
        </div>

        <div className="gm-glass-sub rounded-xl p-3.5 space-y-1.5 text-xs">
          <p className="font-bold text-[#F4F0E6] inline-flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-[#43C6A5]" />
            Recipient Identity Verification
          </p>
          <p className="font-mono text-[11px] text-[#E6C98A]">{report.recipientVerification.status}</p>
          {report.recipientVerification.upiIds.length > 0 && (
            <p className="text-[#AEBBC9]">UPI: {report.recipientVerification.upiIds.join(", ")}</p>
          )}
          {report.recipientVerification.discrepancies.map((d, i) => (
            <p key={i} className="text-[#E87575]">{d}</p>
          ))}
          {report.recipientVerification.unverifiedNotes.map((n, i) => (
            <p key={i} className="text-[#AEBBC9] italic">{n}</p>
          ))}
        </div>
      </div>

      {/* Sources & Timestamp */}
      <div className="pt-2 border-t border-[#C6A15B]/20 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#AEBBC9]">
        <span>Sources: {report.sources.join(" · ")}</span>
        <span className="font-mono">
          Checked: {new Date(report.checkedAt).toLocaleTimeString()} ({report.latencyMs}ms)
        </span>
      </div>
    </div>
  );
};
