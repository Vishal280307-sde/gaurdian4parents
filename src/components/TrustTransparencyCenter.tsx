import React from "react";
import { Database, Eye, Lock, ShieldCheck, Trash2, Users } from "lucide-react";
import { GuardianCard } from "./ui/DesignSystem";
import type { LangCode } from "../types/guardian";

interface TrustTransparencyCenterProps {
  lang: LangCode;
}

export const TrustTransparencyCenter: React.FC<TrustTransparencyCenterProps> = ({ lang }) => {
  const pillars =
    lang === "hi"
      ? [
          {
            icon: Eye,
            title: "डेटा एक्सेस और संग्रह सीमा",
            body: "हम केवल वही जानकारी प्रोसेस करते हैं जिसे आप स्कैन या साझा करते हैं (QR टेक्स्ट, संदिग्ध लिंक, कॉल टाइमिंग मेटाडेटा)। शून्य कॉल-ऑडियो रिकॉर्डिंग, और कोई बैंक PIN/OTP संग्रह नहीं।",
          },
          {
            icon: Users,
            title: "परिवार के साथ अनुमति-आधारित साझाकरण",
            body: "लिंक्ड गार्जियन केवल वही अलर्ट या भुगतान अनुरोध देखते हैं जिनकी आपने अनुमति दी है। क्रॉस-अकाउंट डेटा लीकेज रोकने के लिए हर API पर बैकएंड सत्यापन लागू है।",
          },
          {
            icon: Lock,
            title: "सहमति और अनुमति निरसन (Revocation)",
            body: "आप किसी भी समय कॉल वॉच, लिंक विश्लेषण या परिवार के सदस्य की अनुमति एक क्लिक में बंद या निरस्त कर सकते हैं।",
          },
          {
            icon: Database,
            title: "सत्यापन स्रोत और सीमाएँ",
            body: "चेतावनियाँ स्थानीय नियम इंजन, सत्यापित बैंक निर्देशिका और (वैकल्पिक) Gemini AI व्याख्या पर आधारित हैं। 'कोई ज्ञात खतरा नहीं' का अर्थ 100% गारंटी नहीं है — भुगतान से पहले हमेशा प्रत्यक्ष पुष्टि करें।",
          },
          {
            icon: Trash2,
            title: "डेटा प्रतिधारण और पूर्ण विलोपन",
            body: "आप नीचे दिए गए Privacy Controls से कभी भी अपना पूरा डेटा JSON में एक्सपोर्ट कर सकते हैं या स्थायी रूप से हटा सकते हैं।",
          },
        ]
      : [
          {
            icon: Eye,
            title: "Data Access & Strict Minimization",
            body: "Guardian processes only the signals you submit or authorize (QR payloads, suspicious URLs, call-timing metadata). Zero call-audio recording, and we never collect bank PINs, CVVs, or OTPs.",
          },
          {
            icon: Users,
            title: "Permission-Based Family Sharing",
            body: "Linked family guardians only view alerts or approvals you explicitly permit. Strict backend authorization prevents cross-account data leakage.",
          },
          {
            icon: Lock,
            title: "Consent & Instant Permission Revocation",
            body: "You control monitoring consents, bank access, and individual family permissions. Any consent or guardian link can be revoked immediately below.",
          },
          {
            icon: ShieldCheck,
            title: "Verification Sources & Honest Limitations",
            body: "Assessments combine deterministic scam rules, verified bank helpline directories, and optional Gemini AI explanations. 'No Known Threat Detected' never guarantees safety — always verify payees directly.",
          },
          {
            icon: Trash2,
            title: "Data Retention, Export & Deletion",
            body: "Call-watcher retention follows your chosen window. You can export your full safety record or permanently erase your personal data anytime below.",
          },
        ];

  return (
    <GuardianCard variant="elevated" padding="md" className="space-y-4">
      <div>
        <h2 className="text-base sm:text-lg font-bold text-[var(--gm-ivory)]">
          {lang === "hi"
            ? "विश्वास और पारदर्शिता केंद्र (Trust & Transparency)"
            : "Trust & Transparency Center"}
        </h2>
        <p className="text-xs text-[var(--gm-silver)] mt-0.5">
          {lang === "hi"
            ? "आपका डेटा कैसे सुरक्षित रहता है, क्या साझा होता है, और आपके अधिकार"
            : "Plain-language overview of data access, permissions, consent, verification sources, and deletion"}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {pillars.map((p, idx) => {
          const Icon = p.icon;
          return (
            <div key={idx} className="gm-glass-sub rounded-xl p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#166B4D] dark:text-[#43C6A5] font-bold text-sm">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{p.title}</span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--gm-ivory)]/90">{p.body}</p>
            </div>
          );
        })}
      </div>
    </GuardianCard>
  );
};
