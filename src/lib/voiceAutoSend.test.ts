import test from "node:test";
import assert from "node:assert/strict";
import { SilenceAutoSendController, mapSpeechRecognitionError } from "./voiceAutoSend.ts";

test("SilenceAutoSendController auto-submits once after silence threshold", async () => {
  const submitted: string[] = [];
  const ctrl = new SilenceAutoSendController({
    silenceThresholdMs: 420,
    onSubmit: (txt) => submitted.push(txt),
  });

  ctrl.start();
  ctrl.updateTranscript("Is this UPI");
  await new Promise((r) => setTimeout(r, 150));
  ctrl.updateTranscript("Is this UPI QR code safe");

  // Wait past 420ms silence threshold
  await new Promise((r) => setTimeout(r, 520));
  assert.deepEqual(submitted, ["Is this UPI QR code safe"]);

  // Further finalize calls must not duplicate submission
  assert.equal(ctrl.finalizeAndSubmit(), false);
  assert.deepEqual(submitted, ["Is this UPI QR code safe"]);
});

test("SilenceAutoSendController ignores empty transcripts and handles unexpected onend", async () => {
  const submitted: string[] = [];
  let emptyTimedOut = false;
  const ctrl = new SilenceAutoSendController({
    silenceThresholdMs: 420,
    onSubmit: (txt) => submitted.push(txt),
    onEmptyTimeout: () => {
      emptyTimedOut = true;
    },
  });

  ctrl.start();
  ctrl.updateTranscript("   ");
  ctrl.handleRecognitionEndedUnexpectedly();
  assert.equal(emptyTimedOut, true);
  assert.equal(submitted.length, 0);

  // Unexpected onend with speech waits for silence threshold rather than immediate submit
  ctrl.start();
  ctrl.updateTranscript("Check this link");
  ctrl.handleRecognitionEndedUnexpectedly();
  assert.equal(submitted.length, 0);
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(submitted, ["Check this link"]);
});

test("SilenceAutoSendController pauseForManualEdit prevents auto-submit", async () => {
  const submitted: string[] = [];
  const ctrl = new SilenceAutoSendController({
    silenceThresholdMs: 420,
    onSubmit: (txt) => submitted.push(txt),
  });

  ctrl.start();
  ctrl.updateTranscript("Check this number");
  ctrl.pauseForManualEdit();
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(submitted.length, 0);
});

test("mapSpeechRecognitionError explains permission denial clearly", () => {
  const enMsg = mapSpeechRecognitionError("not-allowed", "en");
  assert.ok(enMsg.toLowerCase().includes("permission"));
  const hiMsg = mapSpeechRecognitionError("not-allowed", "hi");
  assert.ok(hiMsg.includes("माइक्रोफ़ोन"));
});
