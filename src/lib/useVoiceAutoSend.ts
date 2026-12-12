import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSpeechRecognitionConstructor,
  mapSpeechRecognitionError,
  SilenceAutoSendController,
  type SpeechRecognitionLike,
  type VoiceAutoSendStatus,
} from "./voiceAutoSend";
import type { LangCode } from "../types/guardian";

interface UseVoiceAutoSendParams {
  lang: LangCode;
  recognitionLang: string;
  silenceThresholdMs?: number;
  onLiveTranscript: (text: string) => void;
  onAutoSubmit: (finalTranscript: string) => Promise<void> | void;
}

export function useVoiceAutoSend({
  lang,
  recognitionLang,
  silenceThresholdMs = 1200,
  onLiveTranscript,
  onAutoSubmit,
}: UseVoiceAutoSendParams) {
  const [status, setStatus] = useState<VoiceAutoSendStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const controllerRef = useRef<SilenceAutoSendController | null>(null);
  const onLiveRef = useRef(onLiveTranscript);
  const onSubmitRef = useRef(onAutoSubmit);

  onLiveRef.current = onLiveTranscript;
  onSubmitRef.current = onAutoSubmit;

  const isSupported = Boolean(getSpeechRecognitionConstructor());

  const stopRecognitionInstance = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
  }, []);

  const cancelListening = useCallback(() => {
    controllerRef.current?.cancel();
    stopRecognitionInstance();
    setStatus("idle");
    setError(null);
  }, [stopRecognitionInstance]);

  const pauseForManualEdit = useCallback(() => {
    if (status === "listening") {
      controllerRef.current?.pauseForManualEdit();
      stopRecognitionInstance();
      setStatus("idle");
    }
  }, [status, stopRecognitionInstance]);

  const stopAndSubmitNow = useCallback(() => {
    stopRecognitionInstance();
    const submitted = controllerRef.current?.finalizeAndSubmit();
    if (!submitted) {
      setStatus("idle");
    }
  }, [stopRecognitionInstance]);

  const startListening = useCallback(async () => {
    setError(null);
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setStatus("error");
      setError(
        lang === "hi"
          ? "इस ब्राउज़र में लाइव स्पीच रिकग्निशन समर्थित नहीं है। कृपया टाइप करें या Chrome/Edge का उपयोग करें।"
          : "Live speech recognition is not supported in this browser. Please type your question or use Chrome/Edge."
      );
      return;
    }

    stopRecognitionInstance();
    controllerRef.current?.cancel();

    setStatus("requesting_permission");
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch {
        setStatus("error");
        setError(mapSpeechRecognitionError("not-allowed", lang));
        return;
      }
    }

    const controller = new SilenceAutoSendController({
      silenceThresholdMs,
      onSubmit: async (finalText) => {
        stopRecognitionInstance();
        setStatus("processing");
        try {
          await onSubmitRef.current(finalText);
        } finally {
          setStatus("idle");
        }
      },
      onEmptyTimeout: () => {
        setStatus("idle");
      },
    });
    controller.start();
    controllerRef.current = controller;

    const rec = new RecognitionCtor();
    rec.lang = recognitionLang || "en-IN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setStatus("listening");
    };

    rec.onresult = (event) => {
      let fullText = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const chunk = event.results[i]?.[0]?.transcript || "";
        fullText += (fullText && chunk ? " " : "") + chunk.trim();
      }
      const clean = fullText.trim();
      onLiveRef.current(clean);
      controller.updateTranscript(clean);
    };

    rec.onerror = (ev) => {
      stopRecognitionInstance();
      controller.cancel();
      setStatus("error");
      setError(mapSpeechRecognitionError(ev?.error, lang));
    };

    rec.onend = () => {
      recognitionRef.current = null;
      controller.handleRecognitionEndedUnexpectedly();
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      stopRecognitionInstance();
      controller.cancel();
      setStatus("error");
      setError(mapSpeechRecognitionError("audio-capture", lang));
    }
  }, [lang, recognitionLang, silenceThresholdMs, stopRecognitionInstance]);

  useEffect(() => {
    return () => {
      controllerRef.current?.cancel();
      stopRecognitionInstance();
    };
  }, [stopRecognitionInstance]);

  return {
    status,
    error,
    isSupported,
    startListening,
    stopAndSubmitNow,
    cancelListening,
    pauseForManualEdit,
    clearError: () => setError(null),
  };
}
