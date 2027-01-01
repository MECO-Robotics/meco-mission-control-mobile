import { formatLoggedTime } from "../../ui/helpers";
import { useBrowseFilters } from "../../ui/useBrowseFilters";
import { useMemo } from "react";
import {
  isWorkLogDraftOwnedBy, reconcilePendingWorkLogDrafts, submittedByMember,
  type PendingWorkLogDraft, type WorkLogDraftSyncStatus,
} from "../../services/workLogDraftSync";
import type { Member, Subsystem, Task, WorkLog } from "../../types/domain";
import type { WorkLogSortMode } from "../../ui/types";

type WorkLogRow = WorkLog & { syncError?: string; syncStatus?: WorkLogDraftSyncStatus };
type Filters = { search: string; subsystemId: string; sort: WorkLogSortMode | "all" };
type Inputs = {
  workLogs: WorkLog[];
  drafts: PendingWorkLogDraft[];
  ownerKey: string | null;
  submissionActor: string | undefined;
  membersById: Record<string, Member>;
  subsystemsById: Record<string, Subsystem>;
  taskById: Record<string, Task>;
};

function trackedHours(log: WorkLogRow) {
  return log.syncStatus || log.recordType === "reconstructed" ? null : log.hours;
}

export function useWorkLogBrowse({
  workLogs, drafts, ownerKey, submissionActor, membersById, subsystemsById, taskById,
}: Inputs) {
  const { filters, updateFilters, resetFilters } = useBrowseFilters<Filters>({ search: "", subsystemId: "all", sort: "recent" });

  const { entries, failedRows, taskLoggedHoursById } = useMemo(() => {
    const owned = drafts.filter((draft) => isWorkLogDraftOwnedBy(draft, ownerKey));
    const pending = reconcilePendingWorkLogDrafts(owned, submittedByMember(workLogs, submissionActor), ownerKey);
    const localRows: WorkLogRow[] = pending.map((draft) => ({
      id: draft.id, syncError: draft.error, syncStatus: draft.status, ...draft.payload,
    }));
    const entries = localRows.concat(workLogs);
    const taskLoggedHoursById: Record<string, number> = {};
    for (const entry of entries) {
      const hours = trackedHours(entry);
      if (hours !== null) taskLoggedHoursById[entry.taskId] = (taskLoggedHoursById[entry.taskId] ?? 0) + hours;
    }
    return {
      entries, taskLoggedHoursById,
      failedRows: localRows.filter(row => row.syncStatus === "failed"),
    };
  }, [drafts, ownerKey, submissionActor, workLogs]);

  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return entries.filter((entry) => {
      const task = taskById[entry.taskId];
      if (filters.subsystemId !== "all" && !task?.subsystemIds.includes(filters.subsystemId)) return false;
      if (!search) return true;
      const participants = entry.participantIds.map((id) => membersById[id]?.name ?? "").join(" ");
      const subsystems = task?.subsystemIds.map((id) => subsystemsById[id]?.name ?? "").join(" ") ?? "";
      return `${entry.notes} ${task?.title ?? ""} ${task?.summary ?? ""} ${participants} ${subsystems}`.toLowerCase().includes(search);
    }).sort((left, right) => {
      const newest = (right.date ?? "").localeCompare(left.date ?? "");
      if (filters.sort === "oldest") return -newest;
      if (filters.sort === "longest") return (right.hours ?? -1) - (left.hours ?? -1) || newest;
      if (filters.sort === "shortest") return (left.hours ?? Infinity) - (right.hours ?? Infinity) || newest;
      return newest;
    });
  }, [entries, filters, membersById, subsystemsById, taskById]);

  const summary = useMemo(() => {
    const people = new Set<string>();
    const tasks = new Set<string>();
    let hours = 0;
    let pending = 0;
    let failed = 0;
    for (const row of rows) {
      if (row.syncStatus) {
        if (row.syncStatus === "failed") failed++;
        else pending++;
        continue;
      }
      tasks.add(row.taskId);
      row.participantIds.forEach((id) => people.add(id));
      hours += trackedHours(row) ?? 0;
    }
    const chips = [
      { label: "Entries", value: String(rows.length - pending - failed) },
      { label: "Tracked hours", value: formatLoggedTime(hours) },
      { label: "People", value: String(people.size) },
      { label: "Tasks", value: String(tasks.size) },
    ];
    if (pending) chips.push({ label: "Pending", value: String(pending) });
    if (failed) chips.push({ label: "Failed", value: String(failed) });
    return chips;
  }, [rows]);

  return { browse: { filters, updateFilters, resetFilters, rows, failedRows, summary }, taskLoggedHoursById };
}
