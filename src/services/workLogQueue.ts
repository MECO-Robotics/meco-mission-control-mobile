import { removePhoto, type LocalPhoto } from "./workLogPhoto";
import type { WorkLog } from "../types/domain";
import { purgeExpiredWorkLogDrafts, loadPendingWorkLogDrafts, savePendingWorkLogDrafts } from "./workLogDraftStorage";
import {
  markPendingWorkLogDraftFailed, markPendingWorkLogDraftSyncing,
  reconcilePendingWorkLogDrafts, removePendingWorkLogDraft, type PendingWorkLogDraft,
} from "./workLogDraftSync";

type Storage = {
  load: (owner: string) => Promise<PendingWorkLogDraft[]>;
  save: (owner: string, drafts: PendingWorkLogDraft[]) => Promise<void>;
};

// An unconfirmed earlier note must settle before a later same-day handoff.
export function readyToUpload(drafts: PendingWorkLogDraft[], index: number, owner: string) {
  const item = drafts[index];
  return !!item && item.ownerKey === owner && item.status !== "syncing" &&
    !(item.status === "failed" && (item.localPhoto || item.rejected)) &&
    !drafts.some((older, i) => i > index && older.ownerKey === owner &&
      older.payload.taskId === item.payload.taskId && older.payload.date === item.payload.date);
}

// Serialize installation-key creation and cross-session loads/writes as well.
let storageTail: Promise<unknown> = Promise.resolve();
function accessStorage<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageTail.then(operation);
  storageTail = result.catch(() => undefined);
  return result;
}

export function cleanWorkLogStorage() {
  return accessStorage(() => purgeExpiredWorkLogDrafts());
}

// The collection is committed only after its serialized durable write succeeds.
// Network requests never hold the write queue, so edits remain responsive.
export function createWorkLogQueue(owner: string | null, storage: Storage = {
  load: loadPendingWorkLogDrafts, save: savePendingWorkLogDrafts,
}, isSessionCurrent: () => boolean = () => true) {
  let drafts: PendingWorkLogDraft[] = [];
  let active = true;
  let generation = 0;
  const isActive = () => active && isSessionCurrent();
  let syncIds: Set<string> | null = null;
  let loaded: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const publish = (next: PendingWorkLogDraft[]) => {
    drafts = next;
    listeners.forEach((listener) => listener());
  };
  const ready = () => {
    if (!owner) return Promise.resolve();
    loaded ??= accessStorage(() => storage.load(owner)).then((next) => {
      if (isActive()) publish(next);
      else drafts = next;
    }).catch((error: unknown) => {
      loaded = undefined;
      throw error;
    });
    return loaded;
  };
  let writes: Promise<unknown> = Promise.resolve();
  const update = (transform: (current: PendingWorkLogDraft[]) => PendingWorkLogDraft[] | Promise<PendingWorkLogDraft[]>) => {
    const operation = writes.then(async () => {
      await ready();
      if (!isActive() || !owner) throw new Error("The work-log queue session changed. Retry after signing in.");
      const next = await accessStorage(async () => {
        if (!isActive()) throw new Error("Session changed.");
        const updated = await transform(drafts);
        if (!isActive()) throw new Error("Session changed.");
        if (updated !== drafts) await storage.save(owner, updated);
        return updated;
      });
      if (next === drafts) return;
      const previous = drafts;
      if (isActive()) publish(next);
      for (const { localPhoto } of previous) {
        if (localPhoto && !next.some(draft => draft.localPhoto?.id === localPhoto.id)) {
          await removePhoto(owner, localPhoto);
        }
      }
    });
    // A failed write is reported to its caller, but cannot poison later retries.
    writes = operation.catch(() => undefined);
    return operation;
  };
  // Drafts are newest first for display. The last server append wins same-day handoffs.
  function schedule(ids: Set<string>, pendingOnly = false) {
    for (const draft of [...drafts].reverse()) {
      if (draft.ownerKey !== owner || (pendingOnly && draft.status !== "pending")) continue;
      // Put explicitly retried drafts back before pending notes, even if the
      // current pass already visited their IDs before another upload started.
      if (draft.status === "pending") ids.delete(draft.id);
      ids.add(draft.id);
    }
  }
  return {
    getSnapshot: () => drafts,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    ready,
    isActive,
    activate: () => { active = true; },
    dispose: () => { active = false; generation += 1; listeners.clear(); },
    update,
    retryFailedPhotos: () => update(current => current.map(draft => {
      if (draft.ownerKey !== owner || !draft.localPhoto || draft.status !== "failed") return draft;
      return { ...draft, status: "pending" as const, error: undefined, rejected: undefined };
    })),
    async sync(serverLogs: WorkLog[], upload: (draft: PendingWorkLogDraft) => Promise<{ replayed?: boolean } | void>,
      onUploaded: (draft: PendingWorkLogDraft) => Promise<void>,
      isSessionError: (error: unknown) => boolean,
      message: (error: unknown) => string,
      wasRejected: (error: unknown) => boolean = () => false,
      attachPhoto?: (photo: LocalPhoto, taskId: string, isCurrent: () => boolean) => Promise<string>,
      refresh?: () => Promise<WorkLog[]>) {
      if (!isActive() || !owner) return null;
      if (syncIds) {
        schedule(syncIds, true);
        return null;
      }
      const ids = new Set<string>();
      syncIds = ids;
      const currentGeneration = generation;
      const canContinue = () => isActive() && generation === currentGeneration;
      try {
        await update((current) => reconcilePendingWorkLogDrafts(current, serverLogs, owner));
        schedule(ids);
        let needsRefresh = false;
        while (canContinue()) {
          const id = ids.values().next().value;
          if (id === undefined) {
            if (!needsRefresh || !refresh) break;
            needsRefresh = false;
            const logs = await refresh();
            if (!canContinue()) break;
            await update(current => {
              const remaining = reconcilePendingWorkLogDrafts(current, logs, owner);
              return current.length === remaining.length ? current : remaining;
            });
            // A lost response can be confirmed by this refresh. Resume waiting
            // handoffs without retrying failed writes in the same pass.
            schedule(ids, true);
            continue;
          }
          ids.delete(id);
          await update((current) => {
            const index = current.findIndex(candidate => candidate.id === id);
            if (!readyToUpload(current, index, owner)) return current;
            return markPendingWorkLogDraftSyncing(current, id);
          });
          let draft = drafts.find((candidate) => candidate.id === id);
          if (!draft || draft.status !== "syncing" || !canContinue()) continue;
          needsRefresh = true;
          let receipt;
          try {
            if (draft.localPhoto) {
              if (!attachPhoto || draft.ownerKey !== owner) throw new Error("Photo unavailable.");
              const photoUrl = await attachPhoto(draft.localPhoto, draft.payload.taskId, canContinue);
              if (!canContinue()) break;
              await update(current => current.map(item => item.id === id
                ? { ...item, localPhoto: undefined, payload: { ...item.payload, photoUrl } } : item));
              draft = drafts.find(candidate => candidate.id === id);
              if (!draft || !canContinue()) continue;
            }
            receipt = await upload(draft);
          } catch (error) {
            if (!canContinue()) break;
            if (isSessionError(error)) throw error;
            const failure = draft?.localPhoto
              ? `${message(error)} Open this draft to retry or remove the photo.`
              : message(error);
            const rejected = Boolean(draft?.localPhoto) || wasRejected(error);
            await update((current) => markPendingWorkLogDraftFailed(current, id, failure, new Date(), rejected));
            continue;
          }
          if (!canContinue()) break;
          await update((current) => removePendingWorkLogDraft(current, id));
          if (canContinue() && !receipt?.replayed) await onUploaded(draft);
        }
        return true;
      } finally {
        syncIds = null;
      }
    },
  };
}
