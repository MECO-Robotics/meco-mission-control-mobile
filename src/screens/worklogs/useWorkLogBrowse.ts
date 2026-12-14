import { useMemo, useState } from "react";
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
  activePersonFilter: string;
  membersById: Record<string, Member>;
  subsystemsById: Record<string, Subsystem>;
  taskById: Record<string, Task>;
};

function trackedHours(log: WorkLog) {
  return log.recordType === "reconstructed" ? null : log.hours;
}

export function useWorkLogBrowse({
  workLogs, drafts, ownerKey, submissionActor, activePersonFilter, membersById, subsystemsById, taskById,
}: Inputs) {
  const [filters, setFilters] = useState<Readonly<Filters>>({ search: "", subsystemId: "all", sort: "recent" });
  const updateFilters = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));

  const { entries, draftCount, failedCount, taskLoggedHoursById } = useMemo(() => {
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
      entries, taskLoggedHoursById, draftCount: owned.length,
      failedCount: owned.filter((draft) => draft.status === "failed").length,
    };
  }, [drafts, ownerKey, submissionActor, workLogs]);

  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (activePersonFilter !== "all" && !entry.participantIds.includes(activePersonFilter)) return false;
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
  }, [activePersonFilter, entries, filters, membersById, subsystemsById, taskById]);

  const summary = useMemo(() => {
    const people = new Set<string>();
    const tasks = new Set<string>();
    let hours = 0;
    for (const row of rows) {
      tasks.add(row.taskId);
      row.participantIds.forEach((id) => people.add(id));
      hours += trackedHours(row) ?? 0;
    }
    const chips = [
      { label: "Entries", value: String(rows.length) },
      { label: "Tracked hours", value: `${hours.toFixed(1)}h` },
      { label: "People", value: String(people.size) },
      { label: "Tasks", value: String(tasks.size) },
    ];
    if (draftCount) chips.push({ label: "Drafts", value: String(draftCount) });
    if (failedCount) chips.push({ label: "Sync failed", value: String(failedCount) });
    return chips;
  }, [draftCount, failedCount, rows]);

  return { browse: { filters, updateFilters, rows, summary }, taskLoggedHoursById };
}
