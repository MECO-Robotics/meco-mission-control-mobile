import { useEffect, useRef, useState } from "react";
import { localTodayDate } from "../../ui/helpers";
import { randomUUID } from "expo-crypto";
import { getClientErrorMessage } from "../../app/appModel";
import {
  cancelWorkLogTimerReminders,
  clearPersistedWorkLogTimerState,
  persistWorkLogTimerState,
  restorePersistedWorkLogTimerReminder,
  schedulePersistedWorkLogTimerReminders,
} from "../../services/workLogTimerNotifications";
import { getWorkLogTimerElapsedMs, type WorkLogTimerState } from "../../data/workLogTimer";

type TimerSession = {
  owner: string;
  loading: Promise<WorkLogTimerState | null>;
  signedOut: boolean;
};

export function useWorkLogTimer(owner: string | null, reportError: (message: string) => void) {
  const [display, setDisplay] = useState<{ owner: string; timer: WorkLogTimerState } | null>(null);
  const timerRef = useRef<WorkLogTimerState | null>(null);
  const session = useRef<TimerSession | null>(null);

  function publish(account: TimerSession, timer: WorkLogTimerState | null) {
    timerRef.current = timer;
    setDisplay(timer && { owner: account.owner, timer });
  }

  useEffect(() => {
    if (!owner) return;
    const account = { owner, loading: restorePersistedWorkLogTimerReminder(owner), signedOut: false };
    session.current = account;
    void account.loading.then(saved => {
      if (!saved) return;
      if (account.signedOut) return cancelWorkLogTimerReminders(saved.reminderNotificationIds);
      if (session.current === account) publish(account, saved);
    }).catch(error => {
      if (session.current === account) reportError(getClientErrorMessage(error));
    });
    return () => {
      session.current = null;
      timerRef.current = null;
    };
  }, [owner, reportError]);

  function save(next: WorkLogTimerState | null) {
    const account = session.current;
    if (!owner || account?.owner !== owner) return;
    const previous = timerRef.current;
    publish(account, next);
    const onError = (error: unknown) => {
      if (session.current === account) reportError(getClientErrorMessage(error));
    };
    const write = next ? persistWorkLogTimerState(owner, next) : clearPersistedWorkLogTimerState(owner);
    void write.catch(onError);
    if (previous?.reminderNotificationIds.length) {
      void cancelWorkLogTimerReminders(previous.reminderNotificationIds).catch(onError);
    }
    if (!next || next.isPaused) return;

    // Each running interval has a distinct identity, even across rapid pause/resume of the same timer.
    void schedulePersistedWorkLogTimerReminders(owner, next).then(ids => {
      if (timerRef.current !== next) return cancelWorkLogTimerReminders(ids);
      publish(account, { ...next, reminderNotificationIds: ids });
    }).catch(onError);
  }

  async function start(taskId?: string) {
    const account = session.current;
    if (!account || account.owner !== owner) return;
    try {
      await account.loading;
    } catch {
      return; // Restore already reported the failure. Don't overwrite a timer we couldn't read.
    }
    if (account !== session.current || timerRef.current) return;
    save({ id: randomUUID(), taskId, workDate: localTodayDate(), elapsedMs: 0, startedAt: Date.now(), isPaused: false, reminderNotificationIds: [] });
  }

  function pause() {
    const running = timerRef.current;
    if (!running || running.id !== timer?.id || session.current?.owner !== owner) return;
    if (running.isPaused) return running;
    const paused = { ...running, elapsedMs: getWorkLogTimerElapsedMs(running), startedAt: null, isPaused: true, reminderNotificationIds: [] };
    save(paused);
    return paused;
  }

  function resume(id: string) {
    const paused = timerRef.current;
    if (paused?.id !== id || !paused.isPaused) return;
    save({ ...paused, startedAt: Date.now(), isPaused: false });
  }

  function discardPaused(id: string) {
    if (timerRef.current?.id === id && timerRef.current.isPaused) save(null);
  }

  function clearOnSignOut() {
    const account = session.current;
    if (!account || account.owner !== owner) return;
    account.signedOut = true;
    save(null);
    session.current = null;
  }

  const timer = display?.owner === owner ? display.timer : null;
  return { timer, start, pause, resume, discardPaused, clearOnSignOut };
}
