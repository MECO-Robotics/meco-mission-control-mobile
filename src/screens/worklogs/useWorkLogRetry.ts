import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import type { PendingWorkLogDraft } from "../../services/workLogDraftSync";
import { readyToUpload } from "../../services/workLogQueue";

export function useWorkLogRetry(drafts: PendingWorkLogDraft[], owner: string | null, busy: boolean, refresh: () => Promise<void>) {
  const queued = owner && drafts.some((_, i) => readyToUpload(drafts, i, owner));
  const delay = useRef(15000);
  useEffect(() => {
    delay.current = 15000;
  }, [owner]);
  useEffect(() => {
    if (!queued) {
      if (!drafts.length) delay.current = 15000;
      return;
    }
    if (busy || drafts.some(draft => draft.status === "syncing")) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const retry = () => {
      clearTimeout(timer);
      delay.current = Math.min(delay.current * 2, 120000);
      void refresh();
    };
    if (!AppState.currentState || AppState.currentState === "active") timer = setTimeout(retry, delay.current);
    const subscription = AppState.addEventListener("change", state => {
      clearTimeout(timer);
      if (state === "active") retry();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [busy, drafts, queued, refresh]);
}
