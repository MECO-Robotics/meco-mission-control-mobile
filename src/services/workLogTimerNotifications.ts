import { getWorkLogTimerElapsedMs, type WorkLogTimerState } from "../data/workLogTimer";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";

const WORK_LOG_TIMER_CHANNEL_ID = "work-log-timer";
const WORK_LOG_TIMER_REMINDER_KIND = "work-log-timer-reminder";
const WORK_LOG_TIMER_REMINDER_MINUTES = [30, 60, 90];
const timerStorageKey = (owner: string) => `meco.active-work-log-timer.v2:${owner}`;

function allowsNotificationDelivery(
  permissions: Notifications.NotificationPermissionsStatus,
) {
  return (
    permissions.granted ||
    permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    permissions.ios?.status === Notifications.IosAuthorizationStatus.EPHEMERAL
  );
}

function isWorkLogTimerReminder(
  notification: Notifications.NotificationRequest,
) {
  return notification.content.data?.kind === WORK_LOG_TIMER_REMINDER_KIND;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function ensureNotificationSetup() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(WORK_LOG_TIMER_CHANNEL_ID, {
      name: "Work timer reminders",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const currentPermissions = await Notifications.getPermissionsAsync();

  if (allowsNotificationDelivery(currentPermissions)) {
    return true;
  }

  const requestedPermissions = await Notifications.requestPermissionsAsync();

  return allowsNotificationDelivery(requestedPermissions);
}

export async function cancelWorkLogTimerReminders(ids: string[]) {
  await Promise.all(ids.map(id => Notifications.cancelScheduledNotificationAsync(id)));
}

export async function schedulePersistedWorkLogTimerReminders(
  owner: string,
  timer: WorkLogTimerState,
) {
  if (timer.isPaused || timer.elapsedMs >= WORK_LOG_TIMER_REMINDER_MINUTES.at(-1)! * 60_000) return [];
  const canNotify = await ensureNotificationSetup();

  if (!canNotify) {
    return [];
  }

  const scheduledIds: string[] = [];

  try {
    for (const minutes of WORK_LOG_TIMER_REMINDER_MINUTES) {
      const seconds = Math.ceil((minutes * 60_000 - getWorkLogTimerElapsedMs(timer)) / 1000);
      if (seconds <= 0) continue;
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Work timer still running",
          body: `${minutes} minutes logged. Pause when you are ready to turn this into a work log.`,
          data: {
            owner,
            elapsedMs: timer.elapsedMs,
            kind: WORK_LOG_TIMER_REMINDER_KIND,
            minutes,
            startedAt: timer.startedAt,
            timerId: timer.id,
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds,
          channelId: WORK_LOG_TIMER_CHANNEL_ID,
        },
      });
      scheduledIds.push(notificationId);
    }
  } catch (error) {
    await cancelWorkLogTimerReminders(scheduledIds);
    throw error;
  }
  return scheduledIds;
}

function numberFromNotificationData(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringFromNotificationData(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function persistedTimerFromUnknown(value: unknown): WorkLogTimerState | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const timer = value as Record<string, unknown>;
  const id = stringFromNotificationData(timer.id);
  const isPaused = timer.isPaused === true;
  const startedAt = numberFromNotificationData(timer.startedAt);

  if (!id || (!isPaused && startedAt === null)) {
    return null;
  }

  return {
    taskId: stringFromNotificationData(timer.taskId) ?? undefined,
    workDate: stringFromNotificationData(timer.workDate) ?? undefined,
    elapsedMs: numberFromNotificationData(timer.elapsedMs) ?? 0,
    id,
    isPaused,
    reminderNotificationIds: [],
    startedAt: isPaused ? null : startedAt,
  };
}

async function readPersistedWorkLogTimerState(owner: string) {
  const rawTimer = await AsyncStorage.getItem(timerStorageKey(owner));

  if (!rawTimer) {
    return null;
  }

  try {
    const persistedTimer = persistedTimerFromUnknown(JSON.parse(rawTimer));

    if (persistedTimer) {
      return persistedTimer;
    }
  } catch {
    // Invalid persisted timer payloads should not keep blocking cleanup.
  }

  await AsyncStorage.removeItem(timerStorageKey(owner));
  return null;
}

export async function persistWorkLogTimerState(
  owner: string,
  timer: WorkLogTimerState,
) {
  await AsyncStorage.setItem(timerStorageKey(owner), JSON.stringify(timer));
}

export async function clearPersistedWorkLogTimerState(owner: string) {
  await AsyncStorage.removeItem(timerStorageKey(owner));
}

export async function restorePersistedWorkLogTimerReminder(owner: string): Promise<WorkLogTimerState | null> {
  const [timer, scheduled] = await Promise.all([
    readPersistedWorkLogTimerState(owner),
    Notifications.getAllScheduledNotificationsAsync(),
  ]);
  // The OS owns reminder IDs. Previous intervals of the same timer can outlive a pause.
  const staleIds: string[] = [];
  for (const notification of scheduled) {
    const data = notification.content.data;
    if (!isWorkLogTimerReminder(notification) || data?.owner !== owner) continue;
    if (timer && !timer.isPaused && timer.id === data.timerId && timer.startedAt === data.startedAt) {
      timer.reminderNotificationIds.push(notification.identifier);
    } else {
      staleIds.push(notification.identifier);
    }
  }
  await cancelWorkLogTimerReminders(staleIds);
  return timer;
}
