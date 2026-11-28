import React, { useEffect, useState } from "react";
import { Sparkles, CheckCircle2, AlertTriangle, Eye, EyeOff, RotateCcw, ExternalLink, Save, Cpu } from "lucide-react";
import { apiFetch } from "../lib/api";
import { GeminiSparkleIcon } from "./GeminiBadgeIcon";
import type { LangCode } from "../types/guardian";

interface GeminiSettingsPanelProps {
  lang: LangCode;
  onConfigChange?: () => void;
}

interface AiConfigResponse {
  geminiConfigured: boolean;
  textModel: string;
  transcribeModel: string;
  maskedKey: string;
  hasKey: boolean;
  fallbackModels: string[];
}

interface TestResult {
  ok: boolean;
  message: string;
  model?: string;
  latencyMs?: number;
  code?: string;
}

export const GeminiSettingsPanel: React.FC<GeminiSettingsPanelProps> = ({ lang, onConfigChange }) => {
  const [config, setConfig] = useState<AiConfigResponse | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState("gemini-2.5-flash");
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  async function loadConfig() {
    setLoading(true);
    try {
      const data = await apiFetch<AiConfigResponse>("/api/ai/config");
      setConfig(data);
      if (data.textModel) {
        setSelectedModel(data.textModel);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadConfig();
  }, []);

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    setSaveStatus(null);
    try {
      const res = await apiFetch<TestResult>("/api/ai/test", {
        method: "POST",
        body: JSON.stringify({
          apiKey: apiKeyInput.trim() || undefined,
          model: selectedModel,
        }),
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Connection test failed.",
        code: "TEST_FAILED",
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveStatus(null);
    setTestResult(null);
    try {
      const res = await apiFetch<AiConfigResponse>("/api/ai/config", {
        method: "POST",
        body: JSON.stringify({
          apiKey: apiKeyInput.trim() || undefined,
          model: selectedModel,
        }),
      });
      setConfig(res);
      setApiKeyInput("");
      setSaveStatus(
        lang === "hi"
          ? "Gemini AI सेटिंग्स सफलतापूर्वक सहेजी गईं।"
          : "Gemini AI settings saved successfully."
      );
      if (onConfigChange) onConfigChange();
    } catch (err) {
      setSaveStatus(
        lang === "hi"
          ? `सहेजने में त्रुटि: ${err instanceof Error ? err.message : "अज्ञात"}`
          : `Save failed: ${err instanceof Error ? err.message : "Unknown error"}`
      );
    }
  }

  const isConfigured = Boolean(config?.geminiConfigured);

  return (
    <div className="gp-card rounded-2xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-gradient-to-br from-[#10243A] to-[#1E293B] border border-[#E6C98A]/35 text-[#E6C98A]">
            <GeminiSparkleIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-sm font-semibold text-[#F4F0E6] flex items-center gap-2">
              <span>{lang === "hi" ? "Google Gemini AI व मॉडल सेटिंग्स" : "Google Gemini AI & Model Configuration"}</span>
            </h2>
            <p className="text-xs text-[#AEBBC9]">
              {lang === "hi"
                ? "वॉइस सहायक, QR/संदेश विश्लेषण व Parents AI के लिए सक्रिय मॉडल प्रबंधित करें।"
                : "Manage active AI model & credentials for Voice Assistant, QR/SMS inspection & Parents AI."}
            </p>
          </div>
        </div>

        {/* Live Status Badge */}
        <div className="flex items-center gap-2">
          {isConfigured ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#0B2825] text-[#43C6A5] border border-[#43C6A5]/40">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{config?.textModel || "gemini-2.5-flash"}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#2B2112] text-[#E6C98A] border border-[#E6C98A]/40">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>{lang === "hi" ? "Guardian Advisor (ऑफ़लाइन)" : "Guardian Advisor (Local)"}</span>
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4 pt-1">
        {/* Model Selector */}
        <div>
          <label className="block text-xs font-medium text-[#AEBBC9] mb-1.5 flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#E6C98A]" />
            <span>{lang === "hi" ? "सक्रिय Gemini मॉडल (Default: gemini-2.5-flash):" : "Active Gemini Model:"}</span>
          </label>
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#071525] border border-[#C6A15B]/35 text-[#F4F0E6] text-xs focus:outline-none focus:border-[#E6C98A] transition-colors"
          >
            <option value="gemini-2.5-flash">gemini-2.5-flash (Recommended — Fast, Multimodal, Thinking)</option>
            <option value="gemini-2.0-flash">gemini-2.0-flash (Fast Multimodal Audio & Vision)</option>
            <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite (Lowest Latency)</option>
            <option value="gemini-2.0-flash-lite">gemini-2.0-flash-lite (Lightweight Fast)</option>
            <option value="gemini-2.5-pro">gemini-2.5-pro (Deep Analysis & Reasoning)</option>
          </select>
        </div>

        {/* API Key Input */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-[#AEBBC9]">
              {lang === "hi" ? "Gemini API Key:" : "Gemini API Key:"}
            </label>
            {config?.hasKey && (
              <span className="text-[11px] text-[#AEBBC9]/75 font-mono">
                {lang === "hi" ? "सहेजी गई कुंजी:" : "Saved:"} {config.maskedKey}
              </span>
            )}
          </div>
          <div className="relative">
            <input
              type={showKey ? "text" : "password"}
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={config?.hasKey ? (lang === "hi" ? "नई कुंजी दर्ज करने के लिए यहां लिखें..." : "Leave blank to keep saved key, or enter new key...") : "AIzaSy..."}
              className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-xl bg-[#071525] border border-[#C6A15B]/35 text-[#F4F0E6] text-xs placeholder:text-[#AEBBC9]/40 focus:outline-none focus:border-[#E6C98A] transition-colors font-mono"
            />
            <button
              type="button"
              onClick={() => setShowKey(!showKey)}
              aria-label={showKey ? "Hide API key" : "Show API key"}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#AEBBC9] hover:text-[#F4F0E6] transition-colors cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#C6A15B] hover:bg-[#D4AF37] text-[#071525] text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-sm active:scale-[0.98]"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{lang === "hi" ? "सेटिंग्स सहेजें" : "Save Settings"}</span>
          </button>

          <button
            type="button"
            disabled={testing || (!apiKeyInput.trim() && !config?.hasKey)}
            onClick={handleTest}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#10243A] hover:bg-[#1C3654] border border-[#C6A15B]/40 hover:border-[#E6C98A] text-xs font-semibold text-[#E6C98A] inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${testing ? "animate-spin" : ""}`} />
            <span>{testing ? (lang === "hi" ? "परीक्षण जारी..." : "Testing Connection...") : (lang === "hi" ? "कनेक्शन जांचें" : "Test Connection")}</span>
          </button>

          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#C6A15B]/25 hover:border-[#E6C98A] text-[#AEBBC9] hover:text-[#F4F0E6] text-xs font-medium inline-flex items-center gap-1.5 transition-colors ml-auto"
          >
            <span>{lang === "hi" ? "मुफ़्त API Key प्राप्त करें" : "Get Free Key"}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </form>

      {/* Test / Save Output Notice */}
      {testResult && (
        <div
          role="alert"
          className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 transition-all ${
            testResult.ok
              ? "bg-[#0B2825] border-[#43C6A5]/50 text-[#43C6A5]"
              : "bg-[#2E1219] border-[#E87575]/50 text-[#E87575]"
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <p className="font-semibold">{testResult.message}</p>
            {!testResult.ok && testResult.code === "GEMINI_MODEL_UNAVAILABLE" && (
              <p className="text-[11px] opacity-90">
                {lang === "hi"
                  ? "सुझाव: gemini-2.5-flash या gemini-2.0-flash चुनें।"
                  : "Tip: Select gemini-2.5-flash or gemini-2.0-flash above."}
              </p>
            )}
          </div>
        </div>
      )}

      {saveStatus && (
        <p className="text-xs font-medium text-[#43C6A5] pt-0.5 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{saveStatus}</span>
        </p>
      )}
    </div>
  );
};
