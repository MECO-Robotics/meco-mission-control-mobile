import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { getWorkLogDraftOwnerKey } from "../../app/appModel";
import { clearPersistedWorkLogTimerState, persistWorkLogTimerState, restorePersistedWorkLogTimerReminder } from "../workLogTimerNotifications";

jest.mock("@react-native-async-storage/async-storage", () => {
  const entries = new Map<string, string>();
  return {
    getItem: async (key: string) => entries.get(key) ?? null,
    setItem: async (key: string, value: string) => { entries.set(key, value); },
    removeItem: async (key: string) => { entries.delete(key); },
  };
});
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(), getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
}));

test("timer recovery matches the original workspace and never reconstructs a deleted or unscoped timer", async () => {
  const owner = getWorkLogDraftOwnerKey("https://one.test", { accountId: "account" })!;
  const otherEndpoint = getWorkLogDraftOwnerKey("https://two.test", { accountId: "account" })!;
  const otherUser = getWorkLogDraftOwnerKey("https://one.test", { accountId: "another" })!;
  const timer = { id: "timer", startedAt: 10, elapsedMs: 42, isPaused: false, reminderNotificationIds: [] };
  const reminder = (identifier: string, owner?: string) => ({
    identifier, trigger: { type: "timeInterval", repeats: false, seconds: 60 }, content: { title: null, subtitle: null, body: null, categoryIdentifier: null, sound: null, data: { kind: "work-log-timer-reminder", owner, timerId: timer.id, startedAt: timer.startedAt } },
  } as Notifications.NotificationRequest);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([reminder("legacy"), reminder("owned", owner)]);
  await AsyncStorage.setItem("meco.active-work-log-timer", JSON.stringify(timer));
  await expect(restorePersistedWorkLogTimerReminder(otherEndpoint)).resolves.toBeNull();
  await persistWorkLogTimerState(owner, timer);
  await expect(restorePersistedWorkLogTimerReminder(otherUser)).resolves.toBeNull();
  await expect(restorePersistedWorkLogTimerReminder(otherEndpoint)).resolves.toBeNull();
  await expect(restorePersistedWorkLogTimerReminder(owner)).resolves.toEqual({ ...timer, reminderNotificationIds: ["owned"] });
  await clearPersistedWorkLogTimerState(owner);
  await expect(restorePersistedWorkLogTimerReminder(owner)).resolves.toBeNull();
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("owned");
});
