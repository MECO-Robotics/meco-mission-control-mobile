import { isTaskBlocked, isTaskOverdue } from "../../data/taskReadiness";
import type { PurchaseItem, Task } from "../../types/domain";
import { formatDate, shiftDateByDays } from "../../ui/helpers";
import type { AppScreenProps } from "../types";

type OverviewInputs = Pick<AppScreenProps,
  "tasks" | "purchaseItems" | "taskById" | "membersById" | "subsystemsById" | "taskDependencies"
>;
const rank = { critical: 0, high: 1, medium: 2 };
type Action = {
  detail: string;
  label: string;
  priority: keyof typeof rank;
} & ({ source: "task"; record: Task } | { source: "purchase"; record: PurchaseItem });

export function homeOverview(inputs: OverviewInputs, today: string) {
  const { tasks, purchaseItems, taskById, membersById, subsystemsById, taskDependencies } = inputs;
  const dueSoon = shiftDateByDays(today, 3);
  const open = tasks.filter(task => task.status !== "complete");
  const actions: Action[] = [];
  for (const task of open) {
    const subsystem = subsystemsById[task.subsystemIds[0]]?.name ?? "FRC work";
    const owner = task.ownerId && membersById[task.ownerId]?.name;
    const add = (label: string, priority: Action["priority"], reason: string) => {
      actions.push({ source: "task", record: task, label, priority, detail: `${subsystem} - ${owner || "Unassigned"} - ${reason}` });
    };
    if (task.isBlocked) {
      add("Blocked task", "critical", "unresolved risk or dependency");
    } else if (isTaskOverdue(task, today)) {
      add("Overdue", "critical", `was due ${formatDate(task.dueDate)}`);
    } else if (task.status === "waiting-for-qa") {
      add("Waiting QA", "high", "needs a QA decision");
    } else if (task.isWaitingOnDependency) {
      const titles = taskDependencies.flatMap(edge => {
        if (edge.taskId !== task.id || edge.kind !== "task" || edge.dependencyType !== "hard") return [];
        const target = taskById[edge.refId];
        return target && target.status !== edge.requiredState ? [target.title] : [];
      });
      add("Dependency wait", "high", `waiting on ${titles.join(", ") || "a milestone, part, or unavailable dependency"}`);
    } else if (task.dueDate && task.dueDate <= dueSoon) {
      add("Due soon", "medium", `due ${formatDate(task.dueDate)}`);
    }
  }

  for (const item of purchaseItems) {
    if (!item.taskId || item.orderStatus !== "not-ordered" || item.approvalStatus === "rejected") continue;
    const taskTitle = taskById[item.taskId]?.title ?? "Procurement work";
    actions.push({
      source: "purchase", record: item, label: "Procurement work",
      priority: item.approvalStatus === "approved" ? "high" : "medium",
      detail: `${taskTitle} - Qty ${item.quantity ?? "unknown"} - ${item.approvalStatus}`,
    });
  }

  return {
    actions: actions.sort((left, right) => rank[left.priority] - rank[right.priority]).slice(0, 8),
    summary: [
      { label: "Open", value: String(open.length) },
      { label: "Blocked", value: String(open.filter(isTaskBlocked).length) },
      { label: "Due now", value: String(open.filter(task => task.dueDate === today).length) },
      { label: "Waiting QA", value: String(open.filter(task => task.status === "waiting-for-qa").length) },
    ],
  };
}
