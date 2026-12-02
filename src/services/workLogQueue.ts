import type { WorkLog } from "../types/domain";
import { loadPendingWorkLogDrafts, savePendingWorkLogDrafts } from "./workLogDraftStorage";
import {
  markPendingWorkLogDraftFailed, markPendingWorkLogDraftSyncing,
  reconcilePendingWorkLogDrafts, removePendingWorkLogDraft, type PendingWorkLogDraft,
} from "./workLogDraftSync";

type Storage = {
  load: (owner: string) => Promise<PendingWorkLogDraft[]>;
  save: (owner: string, drafts: PendingWorkLogDraft[]) => Promise<void>;
};

// Serialize installation-key creation and cross-session loads/writes as well.
let storageTail: Promise<unknown> = Promise.resolve();
function accessStorage<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageTail.then(operation);
  storageTail = result.catch(() => undefined);
  return result;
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
  const update = (transform: (current: PendingWorkLogDraft[]) => PendingWorkLogDraft[]) => {
    const operation = writes.then(async () => {
      await ready();
      if (!isActive() || !owner) throw new Error("The work-log queue session changed. Retry after signing in.");
      const next = transform(drafts);
      if (next === drafts) return;
      await accessStorage(() => storage.save(owner, next));
      if (isActive()) publish(next);
    });
    // A failed write is reported to its caller, but cannot poison later retries.
    writes = operation.catch(() => undefined);
    return operation;
  };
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
    async sync(serverLogs: WorkLog[], upload: (draft: PendingWorkLogDraft) => Promise<void>,
      onUploaded: (draft: PendingWorkLogDraft) => Promise<void>,
      isSessionError: (error: unknown) => boolean,
      message: (error: unknown) => string,
      wasRejected: (error: unknown) => boolean = () => false) {
      if (!isActive() || !owner) return null;
      if (syncIds) {
        // Set iteration includes IDs appended while an earlier upload awaits its response.
        for (const draft of drafts) syncIds.add(draft.id);
        return null;
      }
      const ids = new Set<string>();
      syncIds = ids;
      const currentGeneration = generation;
      const canContinue = () => isActive() && generation === currentGeneration;
      let errorMessage: string | null = null;
      try {
        await update((current) => reconcilePendingWorkLogDrafts(current, serverLogs, owner));
        for (const draft of drafts) ids.add(draft.id);
        for (const id of ids) {
          if (!canContinue()) break;
          await update((current) => markPendingWorkLogDraftSyncing(current, id));
          const draft = drafts.find((candidate) => candidate.id === id);
          if (!draft || !canContinue()) continue;
          try {
            await upload(draft);
          } catch (error) {
            if (!canContinue()) break;
            if (isSessionError(error)) throw error;
            const failure = message(error);
            await update((current) => markPendingWorkLogDraftFailed(current, id, failure, new Date(), wasRejected(error)));
            errorMessage ??= failure;
            continue;
          }
          if (!canContinue()) break;
          await update((current) => removePendingWorkLogDraft(current, id));
          if (canContinue()) await onUploaded(draft);
        }
        return { error: errorMessage };
      } finally {
        syncIds = null;
      }
    },
  };
}
