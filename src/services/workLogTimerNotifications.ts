import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";

const WORK_LOG_TIMER_CHANNEL_ID = "work-log-timer";
const WORK_LOG_TIMER_REMINDER_KIND = "work-log-timer-reminder";
const WORK_LOG_TIMER_REMINDER_MINUTES = [30, 60, 90];
const timerStorageKey = (owner: string) => `meco.active-work-log-timer.v2:${owner}`;

export type PersistedWorkLogTimerReminder = {
  elapsedMs: number;
  id: string;
  isPaused?: boolean;
  reminderNotificationIds: string[];
  startedAt: number | null;
};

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

async function getScheduledWorkLogTimerReminderIds(owner: string) {
  const scheduledNotifications =
    await Notifications.getAllScheduledNotificationsAsync();

  return scheduledNotifications
    .filter((request) => isWorkLogTimerReminder(request) && request.content.data?.owner === owner)
    .map((notification) => notification.identifier);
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

export async function cancelWorkLogTimerReminders(owner: string, notificationIds?: string[]) {
  const idsToCancel =
    notificationIds ?? await getScheduledWorkLogTimerReminderIds(owner);

  await Promise.all(
    idsToCancel.map((notificationId) =>
      Notifications.cancelScheduledNotificationAsync(notificationId),
    ),
  );
}

export async function schedulePersistedWorkLogTimerReminders(
  owner: string,
  timer: PersistedWorkLogTimerReminder,
) {
  const canNotify = await ensureNotificationSetup();

  if (!canNotify) {
    return [];
  }

  const scheduledIds: string[] = [];

  for (const minutes of WORK_LOG_TIMER_REMINDER_MINUTES) {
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
        seconds: minutes * 60,
        channelId: WORK_LOG_TIMER_CHANNEL_ID,
      },
    });
    scheduledIds.push(notificationId);
  }

  return scheduledIds;
}

function numberFromNotificationData(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringFromNotificationData(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function persistedTimerFromUnknown(value: unknown) {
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

  const reminderNotificationIds = Array.isArray(timer.reminderNotificationIds)
    ? timer.reminderNotificationIds.filter(
        (notificationId): notificationId is string =>
          typeof notificationId === "string" && notificationId.length > 0,
      )
    : [];

  return {
    elapsedMs: numberFromNotificationData(timer.elapsedMs) ?? 0,
    id,
    isPaused,
    reminderNotificationIds,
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
  timer: PersistedWorkLogTimerReminder,
) {
  await AsyncStorage.setItem(timerStorageKey(owner), JSON.stringify(timer));
}

export async function clearPersistedWorkLogTimerState(owner: string) {
  await AsyncStorage.removeItem(timerStorageKey(owner));
}

export async function restorePersistedWorkLogTimerReminder(owner: string): Promise<PersistedWorkLogTimerReminder | null> {
  const [storedTimer, scheduledNotifications] = await Promise.all([
    readPersistedWorkLogTimerState(owner),
    Notifications.getAllScheduledNotificationsAsync(),
  ]);
  const timerReminders = scheduledNotifications.filter((request) => isWorkLogTimerReminder(request) && request.content.data?.owner === owner);

  // A notification can outlive a saved or discarded timer. It only supplies
  // reminder IDs for a timer that still exists in this owner's storage.
  if (!storedTimer) {
    await cancelWorkLogTimerReminders(owner, timerReminders.map((entry) => entry.identifier));
    return null;
  }
  return {
    ...storedTimer,
    reminderNotificationIds: timerReminders
      .filter((entry) => entry.content.data?.timerId === storedTimer.id)
      .map((entry) => entry.identifier),
  };
}
