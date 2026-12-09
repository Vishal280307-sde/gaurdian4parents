import React, { useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, QrCode, ShieldCheck, Users, Volume2, Sparkles } from "lucide-react";
import { GuardianButton, GuardianModal } from "./ui/DesignSystem";
import { isTtsSupported, speakAlertText, stopSpeaking } from "../lib/tts";
import type { LangCode, TabKey, VoiceLangCode } from "../types/guardian";

interface GuidedWalkthroughModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  voiceLang: VoiceLangCode;
  onNavigate: (tab: TabKey) => void;
}

export const GuidedWalkthroughModal: React.FC<GuidedWalkthroughModalProps> = ({
  open,
  onClose,
  lang,
  voiceLang,
  onNavigate,
}) => {
  const [step, setStep] = useState(0);

  const steps =
    lang === "hi"
      ? [
          {
            title: "1. कभी भी QR या लिंक की जाँच करें",
            desc: "पैसे भेजने से पहले किसी भी UPI QR कोड को स्कैन करें या संदिग्ध लिंक पेस्ट करें। Guardian AI साफ़ भाषा में खतरे और कारण बताता है।",
            tip: "यह सेवा कभी भी आपके बैंक PIN या OTP नहीं मांगती।",
            icon: QrCode,
            target: "scam_qr" as TabKey,
          },
          {
            title: "2. 7-चरण सुरक्षा हस्तक्षेप",
            desc: "जब कोई संदिग्ध कॉल, SMS या भुगतान संकेत मिलता है, Guardian AI तुरंत पहचान करता है, जांचता है, समझाता है और अगले सुरक्षित कदम बताता है।",
            tip: "हम कभी झूठा दावा नहीं करते कि कोई भुगतान 100% सुरक्षित है — हमेशा वास्तविक सबूत दिखाते हैं।",
            icon: ShieldCheck,
            target: "overview" as TabKey,
          },
          {
            title: "3. परिवार से 'सत्यापन में मदद' लें",
            desc: "यदि आपको किसी संदेश या भुगतान पर संदेह हो, तो एक टैप में अपने जुड़े हुए परिवार के सदस्य को 'Help Me Verify' अनुरोध भेजें।",
            tip: "आप अपनी अनुमति सेटिंग्स में यह नियंत्रित करते हैं कि परिवार क्या देख सकता है।",
            icon: Users,
            target: "approvals" as TabKey,
          },
          {
            title: "4. आसान मोड और बोलकर सुनें",
            desc: "ऊपर दिए गए मोड स्विच से Simple Mode चुनें ताकि बड़े बटन और सरल भाषा दिखे। हर चेतावनी पर 'बोलकर सुनें' बटन उपलब्ध है।",
            tip: "आप नीचे दाईं ओर Voice Assistant से किसी भी भाषा में बात कर सकते हैं।",
            icon: Sparkles,
            target: "parents_ai" as TabKey,
          },
        ]
      : [
          {
            title: "1. Check Any QR Code, Call, or Link First",
            desc: "Before paying or tapping a link, scan the UPI QR or paste the message. Guardian AI explains risks in plain language without technical jargon.",
            tip: "Guardian never asks for your bank PIN, CVV, or OTP.",
            icon: QrCode,
            target: "scam_qr" as TabKey,
          },
          {
            title: "2. 7-Stage Guardian Intervention",
            desc: "When suspicious signals appear, Guardian runs: Detect → Assess → Explain → Warn → Guide → Escalate → Follow up — showing real evidence only.",
            tip: "We never guess or claim a transaction is 100% safe without verified proof.",
            icon: ShieldCheck,
            target: "overview" as TabKey,
          },
          {
            title: "3. 'Help Me Verify' with Trusted Family",
            desc: "Unsure about a request? Tap 'Help Me Verify' on any alert to ask your linked family guardian to review it before you act.",
            tip: "Family members only see what you explicitly permit in the Trust & Privacy Center.",
            icon: Users,
            target: "approvals" as TabKey,
          },
          {
            title: "4. Simple Mode, Font Size & Read Aloud",
            desc: "Use Simple Mode for larger buttons and calm plain-English/Hindi cards, switch between Warm Ivory Light or Forest Dark themes, and tap Read Aloud anytime.",
            tip: "You can reopen this walkthrough anytime from the top bar.",
            icon: Sparkles,
            target: "parents_ai" as TabKey,
          },
        ];

  const current = steps[step];
  const Icon = current.icon;

  const handleSpeak = () => {
    stopSpeaking();
    speakAlertText(`${current.title}. ${current.desc} ${current.tip}`, voiceLang);
  };

  return (
    <GuardianModal
      open={open}
      onClose={() => {
        stopSpeaking();
        onClose();
      }}
      title={lang === "hi" ? "Guardian AI 2.0 — त्वरित मार्गदर्शन" : "Guardian AI 2.0 — Guided Walkthrough"}
      subtitle={
        lang === "hi"
          ? `चरण ${step + 1} / ${steps.length} · सरल और सुरक्षित शुरुआत`
          : `Step ${step + 1} of ${steps.length} · Simple, step-by-step orientation`
      }
    >
      <div className="space-y-5">
        {/* Progress pills */}
        <div className="flex items-center gap-2">
          {steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`Step ${idx + 1}`}
              className={`h-2 flex-1 rounded-full transition-all cursor-pointer ${
                idx === step
                  ? "bg-[#166B4D] dark:bg-[#43C6A5]"
                  : idx < step
                    ? "bg-[#C6A15B]"
                    : "bg-[var(--gm-border)]"
              }`}
            />
          ))}
        </div>

        <div className="gm-glass-sub rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#166B4D]/15 border border-[#43C6A5]/35 flex items-center justify-center text-[#166B4D] dark:text-[#43C6A5]">
              <Icon className="w-6 h-6" />
            </div>
            {isTtsSupported() && (
              <GuardianButton variant="secondary" size="sm" onClick={handleSpeak}>
                <Volume2 className="w-4 h-4" />
                <span>{lang === "hi" ? "बोलकर सुनें" : "Read Aloud"}</span>
              </GuardianButton>
            )}
          </div>

          <h3 className="text-lg font-bold text-[var(--gm-ivory)]">{current.title}</h3>
          <p className="text-sm leading-relaxed text-[var(--gm-ivory)]/90">{current.desc}</p>
          <div className="rounded-xl border border-[#C6A15B]/35 bg-[#C6A15B]/10 px-3.5 py-2.5 text-xs font-medium text-[var(--gm-ivory)] flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#166B4D] dark:text-[#43C6A5] shrink-0 mt-0.5" />
            <span>{current.tip}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <GuardianButton
              variant="secondary"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{lang === "hi" ? "पिछला" : "Back"}</span>
            </GuardianButton>
            <GuardianButton
              variant="ghost"
              size="sm"
              onClick={() => {
                onNavigate(current.target);
                onClose();
              }}
            >
              <span>{lang === "hi" ? "यह अनुभाग खोलें" : "Open This Section"}</span>
            </GuardianButton>
          </div>

          {step < steps.length - 1 ? (
            <GuardianButton variant="emerald" size="md" onClick={() => setStep((s) => s + 1)}>
              <span>{lang === "hi" ? "अगला" : "Next"}</span>
              <ChevronRight className="w-4 h-4" />
            </GuardianButton>
          ) : (
            <GuardianButton
              variant="primary"
              size="md"
              onClick={() => {
                try {
                  localStorage.setItem("guardian_walkthrough_done", "1");
                } catch {
                  // ignore
                }
                stopSpeaking();
                onClose();
              }}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{lang === "hi" ? "शुरू करें" : "Finish & Protect"}</span>
            </GuardianButton>
          )}
        </div>
      </div>
    </GuardianModal>
  );
};
