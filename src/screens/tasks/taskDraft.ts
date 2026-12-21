import type { Mechanism, PartInstance, Task, TaskDependency, TaskPriority, TaskStatus } from "../../types/domain";
import { localTodayDate } from "../../ui/helpers";

export type TaskDependencyDraft<T extends TaskDependency = TaskDependency> = T extends TaskDependency ? Omit<T, "id" | "taskId" | "createdAt"> : never;

export type TaskDraft = Pick<Task, "workstreamIds" | "subsystemIds" | "mechanismIds" | "partInstanceIds" | "scheduleRefs" | "projectId" | "assigneeIds" | "manufacturingDetails"> & {
  title: string;
  summary: string;
  workTypeId: string;
  responsibleGroupId: string;
  ownerId: string;
  mentorId: string;
  startDate: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  estimatedHours: string;
  dependencies: TaskDependencyDraft[];
  checklistItemsText: string;
};

export function buildTaskDraft(seed?: Partial<Task>): TaskDraft {
  return {
    title: seed?.title ?? "",
    summary: seed?.summary ?? "",
    projectId: seed?.projectId ?? "",
    workTypeId: seed?.workTypeId ?? "",
    responsibleGroupId: seed?.responsibleGroupId ?? "",
    subsystemIds: [...(seed?.subsystemIds ?? [])],
    workstreamIds: [...(seed?.workstreamIds ?? [])],
    assigneeIds: [...(seed?.assigneeIds ?? [])],
    mechanismIds: [...(seed?.mechanismIds ?? [])],
    partInstanceIds: [...(seed?.partInstanceIds ?? [])],
    scheduleRefs: [...(seed?.scheduleRefs ?? [])],
    ownerId: seed?.ownerId ?? "",
    mentorId: seed?.mentorId ?? "",
    startDate: seed?.startDate ?? (seed ? "" : localTodayDate()),
    dueDate: seed?.dueDate ?? (seed ? "" : localTodayDate()),
    priority: seed?.priority ?? "medium",
    status: seed?.status ?? "not-started",
    manufacturingDetails: seed?.manufacturingDetails ?? null,
    estimatedHours: typeof seed?.estimatedHours === "number" ? String(seed.estimatedHours) : "0",
    dependencies: [],
    checklistItemsText: seed?.checklistItems?.join("\n") ?? "",
  };
}

function partSubsystemId(part: PartInstance | undefined) {
  return part?.location.kind === "installed" ? part.location.subsystemId : part?.intendedSubsystemId;
}
function partMechanismId(part: PartInstance | undefined) {
  return part?.location.kind === "installed" ? part.location.mechanismId : part?.intendedMechanismId;
}
function firstSelected<T extends { id: string }>(ids: string[], options: T[]) {
  for (const id of ids) {
    const match = options.find(item => item.id === id);
    if (match) return match;
  }
}

// Target arrays have independent orders. Each picker edits the first selected child of its visible parent.
export function taskTargetSelection(draft: TaskDraft, mechanisms: Mechanism[], parts: PartInstance[]) {
  const subsystemId = draft.subsystemIds[0];
  const mechanismOptions = mechanisms.filter(item => item.subsystemId === subsystemId);
  const mechanism = firstSelected(draft.mechanismIds, mechanismOptions);
  const partOptions = parts.filter(part => mechanism
    ? partMechanismId(part) === mechanism.id
    : subsystemId && partSubsystemId(part) === subsystemId && !partMechanismId(part));
  const part = firstSelected(draft.partInstanceIds, partOptions);
  return { mechanismOptions, mechanism, partOptions, part };
}

function replaceTarget(ids: string[], current: string | undefined, next: string) {
  if (!current) return next ? [...ids, next] : ids;
  return ids.filter(id => id !== next).flatMap(id => id !== current ? [id] : next ? [next] : []);
}

export function selectTaskSubsystem(draft: TaskDraft, id: string, mechanisms: Mechanism[], parts: PartInstance[]): TaskDraft {
  const previous = draft.subsystemIds[0];
  if (id === (previous ?? "")) return draft;
  const removed = new Set(mechanisms.filter(item => item.subsystemId === previous).map(item => item.id));
  const remaining: TaskDraft = {
    ...draft,
    subsystemIds: replaceTarget(draft.subsystemIds, previous, id),
    mechanismIds: draft.mechanismIds.filter(item => !removed.has(item)),
    partInstanceIds: draft.partInstanceIds.filter(candidate => {
      const part = parts.find(item => item.id === candidate);
      return !previous || !part || (partSubsystemId(part) !== previous && !removed.has(partMechanismId(part) ?? ""));
    }),
  };
  const { mechanism, mechanismOptions } = taskTargetSelection(remaining, mechanisms, parts);
  if (!id || mechanism || !mechanismOptions.length) return remaining;
  return selectTaskMechanism(remaining, mechanismOptions[0].id, mechanisms, parts);
}

export function selectTaskMechanism(draft: TaskDraft, id: string, mechanisms: Mechanism[], parts: PartInstance[]): TaskDraft {
  const { mechanism, mechanismOptions } = taskTargetSelection(draft, mechanisms, parts);
  if (id === (mechanism?.id ?? "") || (id && !mechanismOptions.some(item => item.id === id))) return draft;
  const remaining = {
    ...draft,
    mechanismIds: replaceTarget(draft.mechanismIds, mechanism?.id, id),
    partInstanceIds: draft.partInstanceIds.filter(candidate =>
      !mechanism || partMechanismId(parts.find(item => item.id === candidate)) !== mechanism.id),
  };
  const { part, partOptions } = taskTargetSelection(remaining, mechanisms, parts);
  if (!id || part || !partOptions.length) return remaining;
  return { ...remaining, partInstanceIds: [...remaining.partInstanceIds, partOptions[0].id] };
}

export function selectTaskPart(draft: TaskDraft, id: string, mechanisms: Mechanism[], parts: PartInstance[]): TaskDraft {
  const { part, partOptions } = taskTargetSelection(draft, mechanisms, parts);
  if (id === (part?.id ?? "") || (id && !partOptions.some(item => item.id === id))) return draft;
  return { ...draft, partInstanceIds: replaceTarget(draft.partInstanceIds, part?.id, id) };
}

export function selectScheduleLink(draft: TaskDraft, value: string): TaskDraft {
  const remaining = draft.scheduleRefs.slice(1);
  if (!value) return { ...draft, scheduleRefs: remaining };
  const separator = value.indexOf(":");
  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1);
  if (!id || (kind !== "meeting" && kind !== "event" && kind !== "milestone")) return draft;
  return { ...draft, scheduleRefs: [{ kind, id }, ...remaining.filter(ref => ref.kind !== kind || ref.id !== id)] };
}

export function taskWriteFields(draft: TaskDraft, existing: Task | null | undefined) {
  return {
    projectId: draft.projectId, workTypeId: draft.workTypeId, responsibleGroupId: draft.responsibleGroupId || null,
    title: draft.title.trim(), summary: draft.summary.trim(), subsystemIds: draft.subsystemIds, mechanismIds: draft.mechanismIds,
    partInstanceIds: draft.partInstanceIds, scheduleRefs: draft.scheduleRefs, workstreamIds: draft.workstreamIds,
    ownerId: draft.ownerId || null, assigneeIds: draft.assigneeIds, requestedById: existing?.requestedById ?? null,
    mentorId: draft.mentorId || null, startDate: draft.startDate || null, dueDate: draft.dueDate || null, priority: draft.priority,
    ...(existing?.status === "unrecorded" && draft.status === "unrecorded" ? {} : { status: draft.status }),
    checklistItems: draft.checklistItemsText.split(/[\r\n]+/).map(line => line.trim()).filter(Boolean),
    estimatedHours: Number(draft.estimatedHours), requiresDocumentation: existing?.requiresDocumentation ?? false,
    manufacturingDetails: draft.manufacturingDetails && {
      ...draft.manufacturingDetails,
      tolerances: draft.manufacturingDetails.tolerances.map(item => item.trim()).filter(Boolean),
      qaRequirements: draft.manufacturingDetails.qaRequirements.map(item => item.trim()).filter(Boolean),
    },
  };
}

export type TaskEditBaseline = { taskId: string; task: Task | null; draft: TaskDraft };

export function taskEditPatch({ taskId, task, draft: original }: TaskEditBaseline, draft: TaskDraft) {
  if (draft === original) return null;
  const before = taskWriteFields(original, task);
  const changed = Object.entries(taskWriteFields(draft, task)).filter(([key, value]) =>
    JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]),
  );
  // A replay can return a newer task. For creates, expect the submitted fields.
  const baseline = task ?? before;
  const expected = Object.fromEntries(changed.map(([key]) => [key, baseline[key as keyof typeof baseline] ?? null]));
  const edges = (value: TaskDraft) => value.dependencies.map(edge => ({ ...edge, taskId }));
  const dependencyEdit = JSON.stringify(original.dependencies) === JSON.stringify(draft.dependencies)
    ? undefined
    : { before: edges(original), after: edges(draft) };
  if (!changed.length && !dependencyEdit) return null;
  const fields = Object.fromEntries(changed);
  return {
    body: JSON.stringify({ ...fields, expected, dependencyEdit }),
    // Preserve the opening values for untouched fields, even when a replay returns a newer task.
    acknowledged: { taskId, task: task && { ...task, ...fields }, draft },
  };
}
