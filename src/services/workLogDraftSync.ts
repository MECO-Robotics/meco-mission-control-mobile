import type { LocalPhoto } from "./workLogPhoto";
import type { WorkLog } from "../types/domain";

export type WorkLogDraftSyncStatus = "pending" | "syncing" | "failed";

export type WorkLogDraftPayload = Pick<WorkLog, "taskId" | "participantIds" | "notes" | "photoUrl"> & {
  date: string;
  hours: number;
};

export type PendingWorkLogDraft = {
  attemptCount: number;
  createdAt: string;
  error?: string;
  rejected?: boolean;
  id: string;
  localPhoto?: LocalPhoto;
  ownerKey?: string;
  payload: WorkLogDraftPayload;
  status: WorkLogDraftSyncStatus;
  updatedAt: string;
};

type EnqueuePendingWorkLogDraftOptions = {
  submissionId?: string;
  attemptCount?: number;
  error?: string;
  localPhoto?: LocalPhoto;
  ownerKey?: string | null;
  status?: WorkLogDraftSyncStatus;
};

function normalizeParticipantIds(participantIds: string[]) {
  return Array.from(
    new Set(
      participantIds
        .map((participantId) => participantId.trim())
        .filter(Boolean),
    ),
  ).sort((left, right) => left.localeCompare(right));
}

export function normalizeWorkLogDraftPayload(
  payload: WorkLogDraftPayload,
): WorkLogDraftPayload {
  return {
    taskId: payload.taskId.trim(),
    date: payload.date.trim(),
    hours: Number(payload.hours),
    participantIds: normalizeParticipantIds(payload.participantIds),
    notes: payload.notes.trim(),
    ...(payload.photoUrl && { photoUrl: payload.photoUrl }),
  };
}

export function isRecordedWorkLog(workLog: WorkLog) {
  return workLog.recordType === undefined || workLog.recordType === "recorded";
}

function isStatus(value: unknown): value is WorkLogDraftSyncStatus {
  return value === "pending" || value === "syncing" || value === "failed";
}

function isPendingWorkLogDraft(value: unknown): value is PendingWorkLogDraft {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  const payload = candidate.payload as Record<string, unknown> | undefined;

  if (!payload) {
    return false;
  }

  return (
    typeof candidate.id === "string" &&
    candidate.id.length > 0 &&
    isStatus(candidate.status) &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.updatedAt === "string" &&
    typeof candidate.attemptCount === "number" &&
    typeof payload.taskId === "string" &&
    typeof payload.date === "string" &&
    typeof payload.hours === "number" && Number.isFinite(payload.hours) && payload.hours > 0 &&
    Array.isArray(payload.participantIds) &&
    payload.participantIds.every((participantId) => typeof participantId === "string") &&
    (candidate.ownerKey === undefined || typeof candidate.ownerKey === "string") &&
    typeof payload.notes === "string" &&
    (candidate.error === undefined || typeof candidate.error === "string")
  );
}

export function parsePendingWorkLogDrafts(rawValue: string | null) {
  if (!rawValue) {
    return [];
  }

  let value: unknown;
  try {
    value = JSON.parse(rawValue);
  } catch {
    return [];
  }

  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isPendingWorkLogDraft).map((draft) => ({
    ...draft,
    payload: normalizeWorkLogDraftPayload(draft.payload),
    // An interrupted PUT can have succeeded without a durable URL. Ask before transferring again.
    ...(draft.status === "syncing" && (draft.localPhoto
      ? { status: "failed" as const, rejected: true, error: "Photo upload interrupted. Retry or remove the photo." }
      : { status: "pending" as const })),
  }));
}

export function enqueuePendingWorkLogDraft(
  drafts: PendingWorkLogDraft[],
  payload: WorkLogDraftPayload,
  now = new Date(),
  options: EnqueuePendingWorkLogDraftOptions = {},
) {
  const normalizedPayload = normalizeWorkLogDraftPayload(payload);
  if (!Number.isFinite(normalizedPayload.hours) || normalizedPayload.hours <= 0) {
    throw new Error("Enter a finite, positive number of hours.");
  }
  const ownerKey = options.ownerKey ?? null;
  const existingDraft = drafts.find(
    (draft) =>
      draft.id === options.submissionId &&
      (draft.ownerKey ?? null) === ownerKey,
  );

  if (existingDraft) {
    // A second save from the same open editor represents the same submission.
    return {
      didCreate: false,
      draft: existingDraft,
      drafts,
    };
  }

  const timestamp = now.toISOString();
  const draft: PendingWorkLogDraft = {
    attemptCount: options.attemptCount ?? 0,
    createdAt: timestamp,
    error: options.error,
    id: options.submissionId ?? `work-log-draft-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    ownerKey: ownerKey ?? undefined,
    localPhoto: options.localPhoto,
    payload: normalizedPayload,
    status: options.status ?? "pending",
    updatedAt: timestamp,
  };

  return {
    didCreate: true,
    draft,
    drafts: [draft, ...drafts],
  };
}

export function markPendingWorkLogDraftSyncing(
  drafts: PendingWorkLogDraft[],
  draftId: string,
  now = new Date(),
) {
  const timestamp = now.toISOString();

  return drafts.map((draft) =>
    draft.id === draftId
      ? {
          ...draft,
          attemptCount: draft.attemptCount + 1,
          error: undefined,
          rejected: undefined,
          status: "syncing" as const,
          updatedAt: timestamp,
        }
      : draft,
  );
}

export function markPendingWorkLogDraftFailed(
  drafts: PendingWorkLogDraft[],
  draftId: string,
  error: string,
  now = new Date(),
  rejected = false,
) {
  const timestamp = now.toISOString();

  return drafts.map((draft) =>
    draft.id === draftId
      ? {
          ...draft,
          error,
          rejected,
          status: "failed" as const,
          updatedAt: timestamp,
        }
      : draft,
  );
}

export function removePendingWorkLogDraft(
  drafts: PendingWorkLogDraft[],
  draftId: string,
) {
  return drafts.filter((draft) => draft.id !== draftId);
}

export function submittedByMember(workLogs: WorkLog[], actorId: string | undefined) {
  return actorId ? workLogs.filter((log) => log.createdById === actorId) : [];
}

export function isWorkLogDraftOwnedBy(
  draft: PendingWorkLogDraft,
  ownerKey: string | null,
) {
  return (draft.ownerKey ?? null) === ownerKey;
}

export function reconcilePendingWorkLogDrafts(
  drafts: PendingWorkLogDraft[],
  serverWorkLogs: WorkLog[],
  ownerKey: string | null = null,
) {
  const submissions = new Set(serverWorkLogs.filter(isRecordedWorkLog).map((log) => log.submissionId));

  return drafts.filter((draft) => {
    if (!isWorkLogDraftOwnedBy(draft, ownerKey)) {
      // Preserve drafts for other signed-in users on shared devices.
      return true;
    }

    return !submissions.has(draft.id);
  });
}
