import type { LangCode } from "../types/guardian";

export type VoiceAutoSendStatus =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "processing"
  | "error";

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export function getSpeechRecognitionConstructor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function mapSpeechRecognitionError(errorCode: string | undefined, lang: LangCode): string {
  const code = String(errorCode || "").toLowerCase();
  if (code === "not-allowed" || code === "service-not-allowed") {
    return lang === "hi"
      ? "माइक्रोफ़ोन की अनुमति अस्वीकार कर दी गई है। कृपया ब्राउज़र सेटिंग्स में माइक्रोफ़ोन की अनुमति दें या नीचे टाइप करें।"
      : "Microphone permission was denied. Please allow microphone access in browser settings or type your question below.";
  }
  if (code === "audio-capture") {
    return lang === "hi"
      ? "कोई माइक्रोफ़ोन नहीं मिला। कृपया अपना माइक्रोफ़ोन जांचें या टाइप करें।"
      : "No microphone was detected. Please check your audio device or type your question.";
  }
  if (code === "no-speech") {
    return lang === "hi"
      ? "कोई आवाज़ सुनाई नहीं दी। माइक दबाकर फिर से बोलें।"
      : "No speech was detected. Tap the microphone and speak clearly.";
  }
  if (code === "network") {
    return lang === "hi"
      ? "स्पीच रिकग्निशन नेटवर्क त्रुटि। कृपया पुनः प्रयास करें या टाइप करें।"
      : "Speech recognition network error. Please retry or type your question.";
  }
  return lang === "hi"
    ? "वॉइस पहचान रुक गई। आप फिर से बोल सकते हैं या नीचे टाइप कर सकते हैं।"
    : "Voice recognition could not complete. You can try again or type below.";
}

export interface SilenceAutoSendOptions {
  silenceThresholdMs?: number;
  onSubmit: (finalTranscript: string) => void;
  onEmptyTimeout?: () => void;
}

/**
 * Controlled silence-detection state machine.
 * Never confuses browser SpeechRecognition `onend` with user silence;
 * only submits after `silenceThresholdMs` of no new speech updates,
 * and enforces a strict single-submission guard.
 */
export class SilenceAutoSendController {
  private readonly silenceThresholdMs: number;
  private readonly onSubmit: (finalTranscript: string) => void;
  private readonly onEmptyTimeout?: () => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private transcript = "";
  private active = false;
  private submitted = false;
  private pausedForEdit = false;

  constructor(options: SilenceAutoSendOptions) {
    this.silenceThresholdMs = Math.max(400, options.silenceThresholdMs ?? 1200);
    this.onSubmit = options.onSubmit;
    this.onEmptyTimeout = options.onEmptyTimeout;
  }

  start(): void {
    this.clearTimer();
    this.transcript = "";
    this.active = true;
    this.submitted = false;
    this.pausedForEdit = false;
  }

  getTranscript(): string {
    return this.transcript;
  }

  isActive(): boolean {
    return this.active;
  }

  hasSubmitted(): boolean {
    return this.submitted;
  }

  updateTranscript(nextText: string): void {
    if (!this.active || this.submitted) return;
    this.transcript = nextText;
    if (this.pausedForEdit) return;

    this.clearTimer();
    if (nextText.trim().length > 0) {
      this.timer = setTimeout(() => {
        this.finalizeAndSubmit();
      }, this.silenceThresholdMs);
    }
  }

  pauseForManualEdit(): void {
    this.pausedForEdit = true;
    this.clearTimer();
  }

  handleRecognitionEndedUnexpectedly(): void {
    if (!this.active || this.submitted || this.pausedForEdit) return;
    const clean = this.transcript.trim();
    if (!clean) {
      this.active = false;
      this.clearTimer();
      this.onEmptyTimeout?.();
      return;
    }
    // Wait out the controlled silence threshold instead of submitting immediately on `onend`
    if (!this.timer) {
      this.timer = setTimeout(() => {
        this.finalizeAndSubmit();
      }, this.silenceThresholdMs);
    }
  }

  finalizeAndSubmit(): boolean {
    this.clearTimer();
    if (this.submitted) return false;
    const clean = this.transcript.trim();
    if (!clean) {
      this.active = false;
      return false;
    }
    this.submitted = true;
    this.active = false;
    this.onSubmit(clean);
    return true;
  }

  cancel(): void {
    this.clearTimer();
    this.active = false;
    this.submitted = false;
    this.pausedForEdit = false;
    this.transcript = "";
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
