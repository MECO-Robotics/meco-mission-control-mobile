import type { Task, TaskDependency } from "../types/domain";

export function isTaskBlocked(task: Pick<Task, "isBlocked" | "isWaitingOnDependency">) {
  return task.isBlocked === true || hasOpenTaskDependency(task);
}
export function hasOpenTaskDependency(task: Pick<Task, "isWaitingOnDependency">) {
  return task.isWaitingOnDependency === true;
}
export function isTaskOverdue(task: Pick<Task, "status" | "dueDate">, today: string) {
  return task.status !== "complete" && task.dueDate !== null && task.dueDate < today;
}
export function getAutoTaskStatus(task: Pick<Task, "status" | "ownerId" | "isBlocked" | "isWaitingOnDependency">) {
  return task.status === "not-started" && task.ownerId && !isTaskBlocked(task)
    ? "in-progress" : task.status;
}
export function isTaskReadyForQaPass(task: Task) {
  return task.status === "waiting-for-qa" && !isTaskBlocked(task);
}

// Only hard links form blocking cycles. Walk downstream once for the whole picker.
export function hardDependentsOf(taskId: string | null, dependencies: TaskDependency[]) {
  const excluded = new Set<string>();
  if (!taskId) return excluded;
  const downstream = new Map<string, string[]>();
  for (const edge of dependencies) {
    if (edge.kind !== "task" || edge.dependencyType !== "hard") continue;
    const ids = downstream.get(edge.refId) ?? [];
    ids.push(edge.taskId);
    downstream.set(edge.refId, ids);
  }
  excluded.add(taskId);
  for (const id of excluded) {
    for (const dependent of downstream.get(id) ?? []) excluded.add(dependent);
  }
  return excluded;
}
