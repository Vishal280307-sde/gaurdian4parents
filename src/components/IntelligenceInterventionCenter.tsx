import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  Volume2,
} from "lucide-react";
import { apiFetch } from "../lib/api";
import { isTtsSupported, speakAlertText, stopSpeaking } from "../lib/tts";
import {
  GuardianAlert,
  GuardianButton,
  GuardianCard,
  GuardianSkeleton,
  RiskBadge,
} from "./ui/DesignSystem";
import type {
  ExperienceMode,
  GuardianIntervention,
  InterventionStage,
  LangCode,
  VoiceLangCode,
} from "../types/guardian";

interface IntelligenceInterventionCenterProps {
  lang: LangCode;
  voiceLang: VoiceLangCode;
  experienceMode: ExperienceMode;
  isParent: boolean;
  onAskFamilyVerify?: (intervention: GuardianIntervention) => void;
  onRefreshState?: () => Promise<void>;
}

const STAGES: { key: InterventionStage; en: string; hi: string }[] = [
  { key: "detect", en: "Detect", hi: "पहचान" },
  { key: "assess", en: "Assess", hi: "मूल्यांकन" },
  { key: "explain", en: "Explain", hi: "व्याख्या" },
  { key: "warn", en: "Warn", hi: "चेतावनी" },
  { key: "guide", en: "Guide", hi: "मार्गदर्शन" },
  { key: "escalate", en: "Escalate", hi: "परिवार को भेजें" },
  { key: "follow_up", en: "Follow up", hi: "फ़ॉलो-अप" },
];

export const IntelligenceInterventionCenter: React.FC<IntelligenceInterventionCenterProps> = ({
  lang,
  voiceLang,
  experienceMode,
  onAskFamilyVerify,
  onRefreshState,
}) => {
  const [interventions, setInterventions] = useState<GuardianIntervention[]>([]);
  const [loading, setLoading] = useState(true);
  const [correlating, setCorrelating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadInterventions = useCallback(async () => {
    try {
      const res = await apiFetch<{ interventions: GuardianIntervention[] }>("/api/interventions");
      setInterventions(res.interventions || []);
    } catch {
      // keep existing
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInterventions();
  }, [loadInterventions]);

  const handleCorrelate = async () => {
    setCorrelating(true);
    setNotice(null);
    try {
      const res = await apiFetch<{
        correlatedCount: number;
        createdIntervention: GuardianIntervention | null;
        signalsEvaluated: string[];
      }>("/api/interventions/correlate", { method: "POST" });

      if (res.createdIntervention) {
        setNotice(
          lang === "hi"
            ? `नया संयुक्त सुरक्षा हस्तक्षेप बनाया गया (${res.createdIntervention.score}/100)।`
            : `Created evidence-based intervention (${res.createdIntervention.score}/100) from ${res.correlatedCount} recent signal(s).`
        );
      } else {
        setNotice(
          lang === "hi"
            ? `पिछले 30 मिनट में ${res.signalsEvaluated.length} संकेत जाँचे गए — कोई नया उच्च-जोखिम हस्तक्षेप आवश्यक नहीं है।`
            : `Evaluated ${res.signalsEvaluated.length} recent signal(s) in the last 30 minutes — no new elevated intervention required.`
        );
      }
      await loadInterventions();
      if (onRefreshState) await onRefreshState();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Correlation failed.");
    } finally {
      setCorrelating(false);
    }
  };

  const handleAction = async (
    id: string,
    action: "acknowledge" | "escalate" | "resolve" | "dismiss"
  ) => {
    setBusyId(id);
    setNotice(null);
    try {
      await apiFetch(`/api/interventions/${encodeURIComponent(id)}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await loadInterventions();
      if (onRefreshState) await onRefreshState();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not update intervention.");
    } finally {
      setBusyId(null);
    }
  };

  const openItems = interventions.filter((i) => i.status !== "resolved" && i.status !== "dismissed");
  const displayed = experienceMode === "simple" ? openItems.slice(0, 3) : interventions.slice(0, 8);

  return (
    <GuardianCard variant="elevated" padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[#166B4D]/15 border border-[#43C6A5]/35 flex items-center justify-center text-[#166B4D] dark:text-[#43C6A5] shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[var(--gm-ivory)]">
              {lang === "hi"
                ? "गार्जियन इंटेलिजेंस और 7-चरण हस्तक्षेप केंद्र"
                : "Guardian Intelligence & 7-Stage Intervention Center"}
            </h2>
            <p className="text-xs text-[var(--gm-silver)]">
              {lang === "hi"
                ? "QR, कॉल, SMS, लिंक और भुगतान संकेतों का साक्ष्य-आधारित सहसंबंध"
                : "Evidence-based correlation across QR, SMS, Call, Link & Payment signals"}
            </p>
          </div>
        </div>

        <GuardianButton
          variant="secondary"
          size="sm"
          disabled={correlating}
          onClick={handleCorrelate}
        >
          <RefreshCw className={`w-4 h-4 ${correlating ? "animate-spin" : ""}`} />
          <span>
            {correlating
              ? lang === "hi"
                ? "जाँच जारी..."
                : "Correlating..."
              : lang === "hi"
                ? "संकेतों का मिलान करें"
                : "Correlate Signals"}
          </span>
        </GuardianButton>
      </div>

      {/* 7-Stage Pipeline Legend */}
      {experienceMode !== "simple" && (
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {STAGES.map((st, idx) => (
            <div
              key={st.key}
              className="rounded-lg border border-[var(--gm-border)] bg-[var(--gm-surface)]/70 px-1.5 py-1.5 text-[11px] font-semibold text-[var(--gm-ivory)]"
            >
              <span className="text-[10px] text-[var(--gm-gold)] block">{idx + 1}</span>
              <span className="truncate block">{lang === "hi" ? st.hi : st.en}</span>
            </div>
          ))}
        </div>
      )}

      {notice && (
        <GuardianAlert tone="info">
          <span>{notice}</span>
        </GuardianAlert>
      )}

      {loading ? (
        <GuardianSkeleton lines={3} />
      ) : displayed.length === 0 ? (
        <div className="gm-glass-sub rounded-xl p-4 flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-[#166B4D] dark:text-[#43C6A5] shrink-0" />
          <div className="text-sm text-[var(--gm-ivory)]">
            <p className="font-semibold">
              {lang === "hi"
                ? "कोई सक्रिय सुरक्षा हस्तक्षेप लंबित नहीं है"
                : "No active security interventions pending"}
            </p>
            <p className="text-xs text-[var(--gm-silver)] mt-0.5">
              {lang === "hi"
                ? "QR, लिंक या कॉल स्कैन करने पर साक्ष्य-आधारित चेतावनी और मार्गदर्शन यहाँ दिखेगा।"
                : "When QR, link, SMS, or call checks detect risk signals, structured guidance appears here."}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((item) => {
            const stageIdx = STAGES.findIndex((s) => s.key === item.stage);
            const title = lang === "hi" ? item.titleHi : item.title;
            const explanation = lang === "hi" ? item.plainExplanationHi : item.plainExplanation;
            const actionText = lang === "hi" ? item.recommendedActionHi : item.recommendedAction;

            return (
              <div
                key={item.id}
                className="gm-glass-sub rounded-2xl p-4 space-y-3 border border-[var(--gm-border)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.riskLevel === "HIGH" ? (
                        <ShieldAlert className="w-4 h-4 text-[var(--gm-coral)] shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-[var(--gm-gold)] shrink-0" />
                      )}
                      <h3 className="text-sm font-bold text-[var(--gm-ivory)]">{title}</h3>
                      <RiskBadge level={item.riskLevel} score={item.score} />
                    </div>
                    <p className="text-[11px] font-mono text-[var(--gm-silver)]">
                      ID: {item.id} · {item.source.replace(/_/g, " ")} ·{" "}
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>

                  {isTtsSupported() && (
                    <GuardianButton
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        stopSpeaking();
                        speakAlertText(`${title}. ${explanation} ${actionText}`, voiceLang);
                      }}
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>{lang === "hi" ? "सुनें" : "Read Aloud"}</span>
                    </GuardianButton>
                  )}
                </div>

                <p className="text-sm leading-relaxed text-[var(--gm-ivory)]">{explanation}</p>

                {item.evidence.length > 0 && (
                  <div className="rounded-xl bg-[var(--gm-surface)]/80 border border-[var(--gm-border)] p-3 space-y-1">
                    <p className="text-xs font-semibold text-[var(--gm-gold)]">
                      {lang === "hi" ? "देखे गए साक्ष्य:" : "Observed Evidence:"}
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-xs text-[var(--gm-ivory)]/90">
                      {item.evidence.map((ev, i) => (
                        <li key={i}>{ev}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="rounded-xl bg-[#166B4D]/10 border border-[#43C6A5]/30 p-3 text-xs text-[var(--gm-ivory)]">
                  <span className="font-bold">
                    {lang === "hi" ? "सुझाया गया कदम: " : "Recommended Action: "}
                  </span>
                  <span>{actionText}</span>
                </div>

                {experienceMode === "advanced" && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--gm-silver)]">
                    <span>
                      Stage: <strong className="text-[var(--gm-ivory)]">{STAGES[stageIdx]?.en || item.stage}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Status: <strong className="text-[var(--gm-ivory)]">{item.status}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Ack: <strong className="text-[var(--gm-ivory)]">{item.acknowledgement}</strong>
                    </span>
                  </div>
                )}

                <p className="text-[11px] text-[var(--gm-silver)] italic">{item.disclaimer}</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {onAskFamilyVerify && item.status !== "resolved" && (
                    <GuardianButton
                      variant="primary"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => onAskFamilyVerify(item)}
                    >
                      <Users className="w-4 h-4" />
                      <span>{lang === "hi" ? "परिवार से सत्यापित करें" : "Help Me Verify"}</span>
                    </GuardianButton>
                  )}
                  {item.acknowledgement === "unacknowledged" && (
                    <GuardianButton
                      variant="secondary"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => handleAction(item.id, "acknowledge")}
                    >
                      <span>{lang === "hi" ? "समझ गया" : "Acknowledge"}</span>
                    </GuardianButton>
                  )}
                  {item.status !== "escalated" && item.status !== "resolved" && (
                    <GuardianButton
                      variant="danger"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => handleAction(item.id, "escalate")}
                    >
                      <span>{lang === "hi" ? "परिवार को अलर्ट भेजें" : "Escalate to Family"}</span>
                    </GuardianButton>
                  )}
                  {item.status !== "resolved" && (
                    <GuardianButton
                      variant="emerald"
                      size="sm"
                      disabled={busyId === item.id}
                      onClick={() => handleAction(item.id, "resolve")}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{lang === "hi" ? "हल हो गया" : "Mark Resolved"}</span>
                    </GuardianButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </GuardianCard>
  );
};
