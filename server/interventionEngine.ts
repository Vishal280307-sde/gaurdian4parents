import { db } from "./db.ts";
import { generateId } from "./security.ts";

export type InterventionSource =
  | "qr_intelligence"
  | "sms_analysis"
  | "phone_fraud"
  | "link_inspection"
  | "payment_signal"
  | "correlated_intelligence";

export type InterventionStage =
  | "detect"
  | "assess"
  | "explain"
  | "warn"
  | "guide"
  | "escalate"
  | "follow_up";

export type InterventionStatus =
  | "open"
  | "in_progress"
  | "escalated"
  | "resolved"
  | "dismissed";

export type InterventionAcknowledgement =
  | "unacknowledged"
  | "acknowledged"
  | "helped_verify"
  | "escalated";

export interface InterventionRecord {
  id: string;
  userId: string;
  source: InterventionSource;
  title: string;
  titleHi: string;
  evidence: string[];
  score: number;
  riskLevel: "LOW" | "MODERATE" | "HIGH";
  verificationStatus: string;
  stage: InterventionStage;
  status: InterventionStatus;
  acknowledgement: InterventionAcknowledgement;
  plainExplanation: string;
  plainExplanationHi: string;
  recommendedAction: string;
  recommendedActionHi: string;
  disclaimer: string;
  createdAt: number;
  updatedAt: number;
  acknowledgedAt: number | null;
  resolvedAt: number | null;
}

const HONEST_DISCLAIMER =
  "Evidence-based assessment only. Guardian AI does not block bank payments, calls, or accounts automatically and never guarantees a transaction is safe without your direct verification.";

export function buildInterventionAssessment(input: {
  source: InterventionSource;
  evidence: string[];
  rawScore: number;
  title: string;
  titleHi: string;
}): {
  score: number;
  riskLevel: "LOW" | "MODERATE" | "HIGH";
  verificationStatus: string;
  stage: InterventionStage;
  plainExplanation: string;
  plainExplanationHi: string;
  recommendedAction: string;
  recommendedActionHi: string;
  disclaimer: string;
} {
  const cleanEvidence = input.evidence.map((e) => String(e).trim()).filter(Boolean);
  const clampedScore = Math.max(0, Math.min(100, Math.round(input.rawScore)));
  const riskLevel: "LOW" | "MODERATE" | "HIGH" =
    clampedScore >= 70 ? "HIGH" : clampedScore >= 35 ? "MODERATE" : "LOW";

  const verificationStatus =
    riskLevel === "HIGH"
      ? "HIGH RISK"
      : riskLevel === "MODERATE"
        ? "CAUTION"
        : cleanEvidence.length > 0
          ? "NO KNOWN THREAT DETECTED"
          : "MANUAL VERIFICATION REQUIRED";

  const stage: InterventionStage = riskLevel === "HIGH" ? "warn" : "guide";

  const plainExplanation =
    riskLevel === "HIGH"
      ? `Multiple warning indicators were observed (${cleanEvidence.slice(0, 2).join("; ") || "elevated risk signal"}). Pause before sending money or sharing any code.`
      : riskLevel === "MODERATE"
        ? `Caution is advised based on observed indicators (${cleanEvidence.slice(0, 2).join("; ") || "unverified signal"}). Verify independently with a trusted family member.`
        : `No known threat indicator was matched in checked records, but always confirm the recipient directly before acting.`;

  const plainExplanationHi =
    riskLevel === "HIGH"
      ? `चेतावनी के स्पष्ट संकेत मिले हैं (${cleanEvidence.slice(0, 2).join("; ") || "उच्च जोखिम संकेत"})। पैसे भेजने या कोई कोड साझा करने से पहले रुकें।`
      : riskLevel === "MODERATE"
        ? `सावधानी बरतें (${cleanEvidence.slice(0, 2).join("; ") || "असत्यापित संकेत"})। आगे बढ़ने से पहले परिवार के सदस्य से पुष्टि करें।`
        : `जाँचे गए रिकॉर्ड में कोई ज्ञात खतरा नहीं मिला, फिर भी भुगतान से पहले प्राप्तकर्ता की सीधी पुष्टि करें।`;

  const recommendedAction =
    riskLevel === "HIGH"
      ? "Do not pay, tap links, or share OTP/PIN. Tap 'Help Me Verify' to ask a linked family guardian or call your bank's official helpline."
      : riskLevel === "MODERATE"
        ? "Confirm the sender/merchant through an official phone number or ask a family guardian to review before proceeding."
        : "Verify the payee name on your UPI/bank screen before confirming any transfer.";

  const recommendedActionHi =
    riskLevel === "HIGH"
      ? "भुगतान न करें, लिंक न खोलें और OTP/PIN साझा न करें। परिवार से 'Help Me Verify' पूछें या बैंक की आधिकारिक हेल्पलाइन पर कॉल करें।"
      : riskLevel === "MODERATE"
        ? "आगे बढ़ने से पहले आधिकारिक नंबर से पुष्टि करें या परिवार के गार्जियन से जाँच करवाएँ।"
        : "किसी भी लेनदेन की पुष्टि से पहले अपनी स्क्रीन पर प्राप्तकर्ता का नाम अवश्य जाँचें।";

  return {
    score: clampedScore,
    riskLevel,
    verificationStatus,
    stage,
    plainExplanation,
    plainExplanationHi,
    recommendedAction,
    recommendedActionHi,
    disclaimer: HONEST_DISCLAIMER,
  };
}

function mapRow(row: Record<string, unknown>): InterventionRecord {
  let evidence: string[] = [];
  try {
    const parsed = JSON.parse(String(row.evidence_json || "[]"));
    if (Array.isArray(parsed)) evidence = parsed.map(String);
  } catch {
    evidence = [];
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    source: row.source as InterventionSource,
    title: String(row.title),
    titleHi: String(row.title_hi),
    evidence,
    score: Number(row.score),
    riskLevel: row.risk_level as "LOW" | "MODERATE" | "HIGH",
    verificationStatus: String(row.verification_status),
    stage: row.stage as InterventionStage,
    status: row.status as InterventionStatus,
    acknowledgement: row.acknowledgement as InterventionAcknowledgement,
    plainExplanation: String(row.plain_explanation),
    plainExplanationHi: String(row.plain_explanation_hi),
    recommendedAction: String(row.recommended_action),
    recommendedActionHi: String(row.recommended_action_hi),
    disclaimer: String(row.disclaimer),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    acknowledgedAt: row.acknowledged_at != null ? Number(row.acknowledged_at) : null,
    resolvedAt: row.resolved_at != null ? Number(row.resolved_at) : null,
  };
}

export async function createIntervention(input: {
  userId: string;
  source: InterventionSource;
  title: string;
  titleHi: string;
  evidence: string[];
  rawScore: number;
}): Promise<InterventionRecord> {
  const now = Date.now();
  const id = generateId("intv");
  const assessed = buildInterventionAssessment(input);

  await db
    .prepare(
      `INSERT INTO guardian_interventions (
        id, user_id, source, title, title_hi, evidence_json, score, risk_level,
        verification_status, stage, status, acknowledgement, plain_explanation,
        plain_explanation_hi, recommended_action, recommended_action_hi, disclaimer,
        created_at, updated_at, acknowledged_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 'unacknowledged', ?, ?, ?, ?, ?, ?, ?, NULL, NULL)`
    )
    .run(
      id,
      input.userId,
      input.source,
      input.title,
      input.titleHi,
      JSON.stringify(input.evidence),
      assessed.score,
      assessed.riskLevel,
      assessed.verificationStatus,
      assessed.stage,
      assessed.plainExplanation,
      assessed.plainExplanationHi,
      assessed.recommendedAction,
      assessed.recommendedActionHi,
      assessed.disclaimer,
      now,
      now
    );

  const row = (await db
    .prepare("SELECT * FROM guardian_interventions WHERE id = ?")
    .get(id)) as Record<string, unknown>;
  return mapRow(row);
}

export async function correlateUserSecuritySignals(userId: string): Promise<{
  correlatedCount: number;
  createdIntervention: InterventionRecord | null;
  signalsEvaluated: string[];
}> {
  const windowStart = Date.now() - 30 * 60 * 1000;
  const recentRisks = (await db
    .prepare(
      `SELECT category, masked_identifier, score, risk_level, main_reason, created_at
       FROM risk_history
       WHERE user_id = ? AND created_at >= ?
       ORDER BY created_at DESC LIMIT 12`
    )
    .all(userId, windowStart)) as {
    category: string;
    masked_identifier: string;
    score: number;
    risk_level: string;
    main_reason: string;
    created_at: number;
  }[];

  const recentCalls = (await db
    .prepare(
      `SELECT call_type, risk_level, suspicion_score, created_at
       FROM call_watcher_calls
       WHERE user_id = ? AND created_at >= ?
       ORDER BY created_at DESC LIMIT 5`
    )
    .all(userId, windowStart)) as {
    call_type: string;
    risk_level: string;
    suspicion_score: number;
    created_at: number;
  }[];

  const evidence: string[] = [];
  const signalsEvaluated: string[] = [];
  let maxScore = 0;

  for (const r of recentRisks) {
    signalsEvaluated.push(`${r.category}:${r.risk_level}`);
    if (r.score >= 35) {
      evidence.push(`${r.category} (${r.masked_identifier}): ${r.main_reason}`);
    }
    if (r.score > maxScore) maxScore = r.score;
  }

  for (const c of recentCalls) {
    signalsEvaluated.push(`Call:${c.risk_level}`);
    if (c.suspicion_score >= 35 || c.risk_level === "high" || c.risk_level === "medium") {
      evidence.push(`Recent ${c.call_type} call flagged (${c.risk_level} risk, score ${c.suspicion_score}/100)`);
    }
    if (c.suspicion_score > maxScore) maxScore = c.suspicion_score;
  }

  if (evidence.length === 0) {
    return {
      correlatedCount: 0,
      createdIntervention: null,
      signalsEvaluated,
    };
  }

  // Cross-signal uplift when 2+ independent categories show caution/high signals in 30m
  const uniqueSources = new Set(signalsEvaluated.map((s) => s.split(":")[0]));
  const correlatedScore = uniqueSources.size >= 2 ? Math.min(100, maxScore + 15) : maxScore;

  const createdIntervention = await createIntervention({
    userId,
    source: uniqueSources.size >= 2 ? "correlated_intelligence" : "payment_signal",
    title:
      uniqueSources.size >= 2
        ? "Correlated Multi-Signal Safety Alert"
        : "Security Signal Review Required",
    titleHi:
      uniqueSources.size >= 2
        ? "संयुक्त बहु-संकेत सुरक्षा चेतावनी"
        : "सुरक्षा संकेत समीक्षा आवश्यक",
    evidence: evidence.slice(0, 5),
    rawScore: correlatedScore,
  });

  return {
    correlatedCount: evidence.length,
    createdIntervention,
    signalsEvaluated,
  };
}

export async function listInterventionsForUser(userId: string): Promise<InterventionRecord[]> {
  const rows = (await db
    .prepare(
      `SELECT * FROM guardian_interventions
       WHERE user_id = ?
       ORDER BY created_at DESC LIMIT 30`
    )
    .all(userId)) as Record<string, unknown>[];
  return rows.map(mapRow);
}

export async function updateInterventionLifecycle(input: {
  interventionId: string;
  actorUserId: string;
  action: "acknowledge" | "escalate" | "resolve" | "dismiss";
}): Promise<InterventionRecord | null> {
  const existing = (await db
    .prepare("SELECT * FROM guardian_interventions WHERE id = ?")
    .get(input.interventionId)) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const ownerId = String(existing.user_id);
  if (ownerId !== input.actorUserId) {
    // Check active guardian link with alert viewing permission
    const link = await db
      .prepare(
        `SELECT id FROM guardian_links
         WHERE parent_user_id = ? AND guardian_user_id = ? AND status = 'active' AND can_view_alerts = 1`
      )
      .get(ownerId, input.actorUserId);
    if (!link) return null;
  }

  const now = Date.now();
  let stage = String(existing.stage);
  let status = String(existing.status);
  let acknowledgement = String(existing.acknowledgement);
  let acknowledgedAt = existing.acknowledged_at != null ? Number(existing.acknowledged_at) : null;
  let resolvedAt = existing.resolved_at != null ? Number(existing.resolved_at) : null;

  if (input.action === "acknowledge") {
    stage = "guide";
    status = "in_progress";
    acknowledgement = "acknowledged";
    acknowledgedAt = acknowledgedAt ?? now;
  } else if (input.action === "escalate") {
    stage = "escalate";
    status = "escalated";
    acknowledgement = "escalated";
    acknowledgedAt = acknowledgedAt ?? now;
  } else if (input.action === "resolve") {
    stage = "follow_up";
    status = "resolved";
    acknowledgedAt = acknowledgedAt ?? now;
    resolvedAt = now;
  } else if (input.action === "dismiss") {
    stage = "follow_up";
    status = "dismissed";
    resolvedAt = now;
  }

  await db
    .prepare(
      `UPDATE guardian_interventions
       SET stage = ?, status = ?, acknowledgement = ?, updated_at = ?, acknowledged_at = ?, resolved_at = ?
       WHERE id = ?`
    )
    .run(stage, status, acknowledgement, now, acknowledgedAt, resolvedAt, input.interventionId);

  const updated = (await db
    .prepare("SELECT * FROM guardian_interventions WHERE id = ?")
    .get(input.interventionId)) as Record<string, unknown>;
  return mapRow(updated);
}
