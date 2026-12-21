import * as Localization from "expo-localization";

import type {
  MemberRole,
  Subsystem,
  TaskStatus,
  WorkLog,
} from "../types/domain";

import { STATUS_GROUPS } from "./constants";
import type {
  MemberDraft,
  StatusGroup,
  SubsystemDraft,
  WorkLogDraft,
} from "./types";
export function formatLoggedTime(hours: number) {
  const minutes = Math.round(hours * 60);
  const whole = Math.floor(minutes / 60);
  if (minutes % 60 === 0) return `${whole}h`;
  return whole ? `${whole}h ${minutes % 60} min` : `${minutes} min`;
}

export function buildWorkLogDraft(seed?: Partial<WorkLog>): WorkLogDraft {
  return {
    taskId: seed?.taskId ?? "",
    date: seed?.date ?? localTodayDate(),
    minutes: typeof seed?.hours === "number" ? String(Number((seed.hours * 60).toFixed(6))) : "",
    participantIdsText: seed?.participantIds?.join(",") ?? "",
    notes: seed?.notes ?? "",
  };
}

export function buildMemberDraft(
  seed?: Partial<{
    email: string;
    photoUrl: string;
    name: string;
    role: MemberRole;
    elevated: boolean;
    plannedWeeklyAttendanceHours: number;
    plannedAttendanceDays: string[];
    plannedAttendanceNotes: string;
  }>,
): MemberDraft {
  return {
    email: seed?.email ?? "",
    photoUrl: seed?.photoUrl ?? "",
    name: seed?.name ?? "",
    role: seed?.role ?? "student",
    elevated:
      seed?.elevated ?? (seed?.role === "lead" || seed?.role === "admin"),
    plannedWeeklyAttendanceHours:
      typeof seed?.plannedWeeklyAttendanceHours === "number"
        ? String(seed.plannedWeeklyAttendanceHours)
        : "0",
    plannedAttendanceDays: seed?.plannedAttendanceDays ?? [],
    plannedAttendanceNotes: seed?.plannedAttendanceNotes ?? "",
  };
}

export function buildSubsystemDraft(seed?: Partial<Subsystem>): SubsystemDraft {
  return {
    name: seed?.name ?? "",
    description: seed?.description ?? "",
    responsibleEngineerId: seed?.responsibleEngineerId ?? "",
    mentorIdsText: seed?.mentorIds?.join(",") ?? "",
  };
}

export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function getStatusGroup(value: string): StatusGroup {
  for (const [group, candidates] of Object.entries(STATUS_GROUPS) as [
    Exclude<StatusGroup, "neutral">,
    Set<string>,
  ][]) {
    if (candidates.has(value)) {
      return group;
    }
  }

  return "neutral";
}

export function timelineProgress(status: TaskStatus): number | null {
  if (status === "unrecorded") {
    return null;
  }

  if (status === "complete") {
    return 1;
  }

  if (status === "waiting-for-qa") {
    return 0.8;
  }

  if (status === "in-progress") {
    return 0.55;
  }

  return 0.18;
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);

  if (!year || !month || !day) {
    return null;
  }

  return new Date(year, month - 1, day);
}

export function getDeviceLocale() {
  const nativeLocale = Localization.getLocales()[0]?.languageTag;

  if (typeof nativeLocale === "string" && nativeLocale.trim().length > 0) {
    return nativeLocale;
  }

  return Intl.DateTimeFormat().resolvedOptions().locale;
}

export function compareNullableDateStrings(left: string | null, right: string | null) {
  if (left === null) return right === null ? 0 : 1;
  if (right === null) return -1;
  return left.localeCompare(right);
}

export function formatDate(value: string | null, locale = getDeviceLocale()) {
  if (!value) return "Date unknown";
  const date = parseDateOnly(value);

  if (!date) {
    return value.slice(5);
  }

  return date.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
  });
}

export function datePortion(dateTime: string) {
  return dateTime.slice(0, 10);
}

export function timePortion(dateTime: string) {
  if (dateTime.length < 16) {
    return "12:00";
  }

  return dateTime.slice(11, 16);
}

export function buildDateTime(date: string, time: string) {
  return `${date}T${time}:00`;
}

export function compareDateTimes(a: string, b: string) {
  return new Date(a).getTime() - new Date(b).getTime();
}

export function localDay(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

export function localTodayDate() {
  return localDay(new Date());
}

export function scheduleDay(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : localDay(date);
}

export function createDateTimeFormatter(locale = getDeviceLocale()) {
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatDateTime(value: string | null, formatter = createDateTimeFormatter()) {
  if (!value) return "Date unknown";
  if (value.length === 10) return formatDate(value);
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? date.toString() : formatter.format(date);
}

export function capitalize(value: string) {
  if (value.length === 0) {
    return value;
  }

  return `${value[0].toUpperCase()}${value.slice(1)}`;
}

export function shiftDateByDays(value: string, dayDelta: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + dayDelta);
  return date.toISOString().slice(0, 10);
}
