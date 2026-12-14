import { useMemo, useState, type SetStateAction } from "react";
import type { Member, Mechanism, Subsystem, Task, ResponsibleGroup } from "../../types/domain";
import type { ArchiveFilterMode, BlockerFilterMode, SummaryChipData, ResponsibleGroupFilter } from "../../ui/types";
import { localTodayDate, shiftDateByDays } from "../../ui/helpers";
import { hasOpenTaskDependency, isTaskBlocked, isTaskOverdue, isTaskReadyForQaPass } from "../../data/taskReadiness";
import { buildTaskQueueSections } from "../../data/taskQueueOrdering";

type QueueInputs = {
  tasks: Task[];
  taskLoggedHoursById: Record<string, number>;
  activeResponsibleGroupId: ResponsibleGroupFilter;
  responsibleGroups: ResponsibleGroup[];
  purchaseTaskIds: Set<string>;
  canMentorApprove: boolean;
  activePersonFilter: string;
  membersById: Record<string, Member>;
  mechanismsById: Record<string, Mechanism>;
  subsystemsById: Record<string, Subsystem>;
};

const initialFilters = {
  taskSearch: "", taskStatusFilter: "all", taskSubsystemFilter: "all",
  taskOwnerFilter: "all", taskPriorityFilter: "all",
  taskArchiveFilter: "active" as ArchiveFilterMode,
  taskBlockerFilter: "all" as BlockerFilterMode,
};

export function useTaskQueue({ tasks, taskLoggedHoursById, activeResponsibleGroupId, responsibleGroups, purchaseTaskIds,
  canMentorApprove, activePersonFilter, membersById, mechanismsById, subsystemsById }: QueueInputs) {
  const [filters, setFilters] = useState(initialFilters);
  const { taskSearch, taskStatusFilter, taskSubsystemFilter, taskOwnerFilter,
    taskPriorityFilter, taskArchiveFilter, taskBlockerFilter } = filters;
  const setFilter = <K extends keyof typeof filters>(key: K, value: SetStateAction<typeof filters[K]>) => {
    setFilters((current) => ({ ...current,
      [key]: typeof value === "function" ? value(current[key]) : value,
    }));
  };
  const today = localTodayDate();
  const indicatorsFor = useMemo(() => {
    const dueSoonThrough = shiftDateByDays(today, 7);
    return (task: Task) => {
      const loggedHours = taskLoggedHoursById[task.id] ?? task.actualHours;
      const blocked = isTaskBlocked(task);
      const flags = {
        blocked,
        clear: !blocked,
        "over-estimate": task.estimatedHours > 0 && loggedHours > task.estimatedHours,
        overdue: isTaskOverdue(task, today),
        "due-soon": task.status !== "complete" && task.dueDate !== null && task.dueDate >= today && task.dueDate <= dueSoonThrough,
        "dependency-wait": hasOpenTaskDependency(task),
        "ready-now": task.status !== "complete" && task.status !== "waiting-for-qa" && !blocked && Boolean(task.ownerId),
        "ready-to-qa": isTaskReadyForQaPass(task),
        "needs-fabrication": task.manufacturingDetails !== null,
        "needs-purchase": purchaseTaskIds.has(task.id),
        unassigned: !task.ownerId,
      } satisfies Record<Exclude<BlockerFilterMode, "all">, boolean>;
      return { loggedHours, flags };
    };
  }, [purchaseTaskIds, taskLoggedHoursById, today]);

  const taskQueueSections = useMemo(() => {
    const search = taskSearch.trim().toLowerCase();

    const candidates = tasks.filter((task) => {
      if (activePersonFilter !== "all" && task.ownerId !== activePersonFilter && task.mentorId !== activePersonFilter) return false;
      if (taskStatusFilter !== "all" && task.status !== taskStatusFilter) return false;
      if (taskArchiveFilter === "active" && task.status === "complete") return false;
      if (taskArchiveFilter === "archived" && task.status !== "complete") return false;
      if (taskBlockerFilter !== "all" && !indicatorsFor(task).flags[taskBlockerFilter]) return false;
      if (taskSubsystemFilter !== "all" && !task.subsystemIds.includes(taskSubsystemFilter)) return false;
      if (taskOwnerFilter !== "all" && task.ownerId !== taskOwnerFilter) return false;
      if (taskPriorityFilter !== "all" && task.priority !== taskPriorityFilter) return false;
      if (!search) return true;

      const subsystemName = task.subsystemIds.map((id) => subsystemsById[id]?.name ?? "").join(" ");
      const ownerName = task.ownerId ? (membersById[task.ownerId]?.name ?? "") : "";
      const mechanismName = task.mechanismIds.map((id) => mechanismsById[id]?.name ?? "").join(" ");
      return `${task.title} ${task.summary} ${subsystemName} ${ownerName} ${mechanismName}`.toLowerCase().includes(search);
    });
    return buildTaskQueueSections({
      activeResponsibleGroupId, responsibleGroups, canViewAllQueues: canMentorApprove, tasks: candidates,
    });
  }, [
    activePersonFilter, activeResponsibleGroupId, canMentorApprove, indicatorsFor, membersById,
    mechanismsById, responsibleGroups, subsystemsById, taskOwnerFilter, taskPriorityFilter,
    taskArchiveFilter, taskBlockerFilter, taskSearch, taskStatusFilter, taskSubsystemFilter, tasks,
  ]);

  const { taskCount, taskSummary } = useMemo(() => {
    let taskCount = 0;
    let loggedHours = 0;
    let ready = 0;
    let readyQa = 0;
    let blocked = 0;
    let waiting = 0;
    let overEstimate = 0;
    let complete = 0;
    for (const section of taskQueueSections) {
      taskCount += section.tasks.length;
      for (const task of section.tasks) {
        const indicators = indicatorsFor(task);
        loggedHours += indicators.loggedHours;
        if (indicators.flags["ready-now"]) ready++;
        if (indicators.flags["ready-to-qa"]) readyQa++;
        if (indicators.flags.blocked) blocked++;
        if (indicators.flags["over-estimate"]) overEstimate++;
        if (task.status === "waiting-for-qa") waiting++;
        if (task.status === "complete") complete++;
      }
    }
    const taskSummary = [
      { label: "Visible tasks", value: String(taskCount) },
      { label: "Ready now", value: String(ready) },
      { label: "Ready QA", value: String(readyQa) },
      { label: "Blocked", value: String(blocked) },
      { label: "Waiting QA", value: String(waiting) },
      { label: "Logged", value: `${loggedHours.toFixed(1)}h` },
      { label: "Over est.", value: String(overEstimate) },
      { label: "Complete", value: String(complete) },
    ] satisfies SummaryChipData[];
    return { taskCount, taskSummary };
  }, [indicatorsFor, taskQueueSections]);

  return {
    filters, setFilter, indicatorsFor, taskCount, taskQueueSections, taskSummary,
    resetFilters: () => setFilters(initialFilters),
  };
}
