import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, PhoneCall, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { apiFetch } from "../lib/api";
import {
  GuardianAlert,
  GuardianButton,
  GuardianCard,
  GuardianInput,
  GuardianSkeleton,
} from "./ui/DesignSystem";
import type { FamilyAssistanceRequest, LangCode } from "../types/guardian";

interface FamilyConnectionItem {
  id: string;
  invite_code: string;
  status: string;
  can_view_alerts: number;
  can_approve_payments: number;
  member_id: string | null;
  member_name: string | null;
  member_username: string | null;
}

interface FamilyTrustNetworkPanelProps {
  lang: LangCode;
  isParent: boolean;
  prefillSummary?: string;
  prefillInterventionId?: string | null;
  prefillEvidence?: string[];
  onRefreshState?: () => Promise<void>;
}

export const FamilyTrustNetworkPanel: React.FC<FamilyTrustNetworkPanelProps> = ({
  lang,
  isParent,
  prefillSummary = "",
  prefillInterventionId = null,
  prefillEvidence = [],
  onRefreshState,
}) => {
  const [connections, setConnections] = useState<FamilyConnectionItem[]>([]);
  const [requests, setRequests] = useState<FamilyAssistanceRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(prefillSummary);
  const [urgency, setUrgency] = useState<"normal" | "high" | "emergency">("high");
  const [submitting, setSubmitting] = useState(false);
  const [noteByReq, setNoteByReq] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (prefillSummary) setSummary(prefillSummary);
  }, [prefillSummary]);

  const loadNetwork = useCallback(async () => {
    try {
      const res = await apiFetch<{
        connections: FamilyConnectionItem[];
        assistanceRequests: FamilyAssistanceRequest[];
      }>("/api/family/trust-network");
      setConnections(res.connections || []);
      setRequests(res.assistanceRequests || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNetwork();
  }, [loadNetwork]);

  const submitHelpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ id: string; notifiedGuardians: number }>(
        "/api/family/help-verify",
        {
          method: "POST",
          body: JSON.stringify({
            summary: summary.trim(),
            category: prefillInterventionId ? "Security Intervention" : "Help Me Verify",
            urgency,
            interventionId: prefillInterventionId,
            evidence: prefillEvidence,
          }),
        }
      );
      setSummary("");
      setFeedback(
        lang === "hi"
          ? `सत्यापन अनुरोध भेजा गया (${res.notifiedGuardians} सक्रिय गार्जियन को सूचना मिली)।`
          : `Help Me Verify sent (${res.notifiedGuardians} active guardian(s) notified).`
      );
      await loadNetwork();
      if (onRefreshState) await onRefreshState();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not send verification request.");
    } finally {
      setSubmitting(false);
    }
  };

  const respondToRequest = async (
    id: string,
    response: "safe_to_proceed" | "do_not_proceed" | "call_me_now"
  ) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/family/help-verify/${encodeURIComponent(id)}/respond`, {
        method: "POST",
        body: JSON.stringify({ response, note: noteByReq[id] || "" }),
      });
      await loadNetwork();
      if (onRefreshState) await onRefreshState();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not record response.");
    }
  };

  const togglePermission = async (
    conn: FamilyConnectionItem,
    field: "canViewAlerts" | "canApprovePayments"
  ) => {
    const nextAlerts =
      field === "canViewAlerts" ? !Boolean(conn.can_view_alerts) : Boolean(conn.can_view_alerts);
    const nextApprovals =
      field === "canApprovePayments"
        ? !Boolean(conn.can_approve_payments)
        : Boolean(conn.can_approve_payments);

    try {
      await apiFetch(`/api/family/links/${encodeURIComponent(conn.id)}/permissions`, {
        method: "PUT",
        body: JSON.stringify({
          canViewAlerts: nextAlerts,
          canApprovePayments: nextApprovals,
        }),
      });
      await loadNetwork();
      if (onRefreshState) await onRefreshState();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not update permissions.");
    }
  };

  return (
    <GuardianCard variant="default" padding="md" className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-[#C6A15B]/15 border border-[#C6A15B]/35 flex items-center justify-center text-[#9A722C] dark:text-[#E6C98A] shrink-0">
          <Users className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base sm:text-lg font-bold text-[var(--gm-ivory)]">
            {lang === "hi"
              ? "फ़ैमिली ट्रस्ट नेटवर्क और सत्यापन सहायता"
              : "Family Trust Network & Help Me Verify"}
          </h2>
          <p className="text-xs text-[var(--gm-silver)]">
            {lang === "hi"
              ? "अनुमति-आधारित पारिवारिक सुरक्षा, त्वरित सत्यापन और आपातकालीन एस्केलेशन"
              : "Permission-based family sharing, verification assistance, and emergency escalation"}
          </p>
        </div>
      </div>

      {feedback && (
        <GuardianAlert tone="info">
          <span>{feedback}</span>
        </GuardianAlert>
      )}

      {/* Help Me Verify Form */}
      <form onSubmit={submitHelpVerify} className="gm-glass-sub rounded-2xl p-4 space-y-3">
        <p className="text-sm font-bold text-[var(--gm-ivory)]">
          {lang === "hi"
            ? "परिवार से 'Help Me Verify' पूछें"
            : "Ask Trusted Family: Help Me Verify"}
        </p>
        <GuardianInput
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder={
            lang === "hi"
              ? "उदाहरण: मुझे बैंक KYC अपडेट के लिए कॉल आया और वे OTP मांग रहे हैं..."
              : "Example: Someone called about electricity disconnection and sent a UPI QR..."
          }
          aria-label="Describe what you want your family to verify"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {(["normal", "high", "emergency"] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUrgency(u)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                  urgency === u
                    ? u === "emergency"
                      ? "gm-emergency-btn border-transparent"
                      : "bg-[#166B4D] text-white border-[#43C6A5]"
                    : "border-[var(--gm-border)] text-[var(--gm-silver)]"
                }`}
              >
                {u.toUpperCase()}
              </button>
            ))}
          </div>
          <GuardianButton type="submit" variant="primary" size="sm" disabled={submitting || !summary.trim()}>
            <ShieldCheck className="w-4 h-4" />
            <span>
              {submitting
                ? lang === "hi"
                  ? "भेजा जा रहा है..."
                  : "Sending..."
                : lang === "hi"
                  ? "परिवार को भेजें"
                  : "Send to Family"}
            </span>
          </GuardianButton>
        </div>
      </form>

      {loading ? (
        <GuardianSkeleton lines={3} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Connections & Granular Permissions */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--gm-silver)]">
              {lang === "hi" ? "जुड़े पारिवारिक सदस्य और अनुमतियाँ" : "Trusted Family Connections & Permissions"}
            </h3>
            {connections.length === 0 ? (
              <p className="text-xs text-[var(--gm-silver)] gm-glass-sub rounded-xl p-3">
                {lang === "hi"
                  ? "अभी कोई पारिवारिक कनेक्शन सक्रिय नहीं है। नीचे आमंत्रण कोड से जोड़ें।"
                  : "No active family connections yet. Use the Invite / Link section below to connect."}
              </p>
            ) : (
              connections.map((c) => (
                <div key={c.id} className="gm-glass-sub rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[var(--gm-ivory)]">
                        {c.member_name || (lang === "hi" ? "लंबित आमंत्रण" : "Pending Invite")}
                      </p>
                      <p className="text-[11px] font-mono text-[var(--gm-silver)]">
                        {c.member_username ? `@${c.member_username}` : `Code: ${c.invite_code}`} ·{" "}
                        {c.status}
                      </p>
                    </div>
                  </div>
                  {isParent && c.status === "active" && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => togglePermission(c, "canViewAlerts")}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                          c.can_view_alerts
                            ? "bg-[#166B4D]/15 border-[#43C6A5]/45 text-[var(--gm-emerald)]"
                            : "border-[var(--gm-border)] text-[var(--gm-silver)]"
                        }`}
                      >
                        {c.can_view_alerts ? "✓ Alerts Shared" : "Alerts Hidden"}
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePermission(c, "canApprovePayments")}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                          c.can_approve_payments
                            ? "bg-[#C6A15B]/20 border-[#C6A15B]/45 text-[var(--gm-gold)]"
                            : "border-[var(--gm-border)] text-[var(--gm-silver)]"
                        }`}
                      >
                        {c.can_approve_payments ? "✓ Payment Approvals" : "No Payment Approvals"}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Assistance Requests */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--gm-silver)]">
              {lang === "hi" ? "हाल के सत्यापन अनुरोध" : "Recent Verification Requests"}
            </h3>
            {requests.length === 0 ? (
              <p className="text-xs text-[var(--gm-silver)] gm-glass-sub rounded-xl p-3">
                {lang === "hi"
                  ? "कोई लंबित सत्यापन अनुरोध नहीं है।"
                  : "No verification requests yet."}
              </p>
            ) : (
              requests.slice(0, 5).map((r) => (
                <div key={r.id} className="gm-glass-sub rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--gm-gold)]">
                      {r.category} · {r.urgency.toUpperCase()}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--gm-silver)]">{r.status}</span>
                  </div>
                  <p className="text-sm text-[var(--gm-ivory)]">{r.summary}</p>
                  {r.guardianResponse ? (
                    <div className="rounded-lg bg-[#166B4D]/12 border border-[#43C6A5]/35 p-2.5 text-xs">
                      <strong>{r.respondedByName || "Family Guardian"}:</strong>{" "}
                      {r.guardianResponse.replace(/_/g, " ").toUpperCase()}
                      {r.guardianNote ? ` — ${r.guardianNote}` : ""}
                    </div>
                  ) : (
                    !isParent && (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={noteByReq[r.id] || ""}
                          onChange={(e) =>
                            setNoteByReq((prev) => ({ ...prev, [r.id]: e.target.value }))
                          }
                          placeholder={lang === "hi" ? "संक्षिप्त सलाह लिखें..." : "Add a brief note..."}
                          className="w-full px-3 py-1.5 rounded-lg border border-[var(--gm-border)] bg-[var(--gm-surface)] text-xs text-[var(--gm-ivory)]"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          <GuardianButton
                            variant="emerald"
                            size="sm"
                            onClick={() => respondToRequest(r.id, "safe_to_proceed")}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Safe</span>
                          </GuardianButton>
                          <GuardianButton
                            variant="danger"
                            size="sm"
                            onClick={() => respondToRequest(r.id, "do_not_proceed")}
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>Do Not Pay</span>
                          </GuardianButton>
                          <GuardianButton
                            variant="primary"
                            size="sm"
                            onClick={() => respondToRequest(r.id, "call_me_now")}
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            <span>Call Me</span>
                          </GuardianButton>
                        </div>
                      </div>
                    )
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </GuardianCard>
  );
};
