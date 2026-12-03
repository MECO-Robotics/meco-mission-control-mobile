import type { Task } from "../../../types/domain";

export function makeTask(overrides: Partial<Task> & Pick<Task, "id" | "title">): Task {
  return {
    projectId: "robot-project", workTypeId: "programming", responsibleGroupId: "robot-build", workstreamIds: [], summary: "",
    subsystemIds: [], mechanismIds: [], partInstanceIds: [], scheduleRefs: [], requestedById: null, ownerId: null, assigneeIds: [], mentorId: null,
    startDate: "2026-09-01", dueDate: "2026-09-30", priority: "medium", status: "not-started", checklistItems: [], estimatedHours: 0, actualHours: 0,
    requiresDocumentation: false, manufacturingDetails: null, ...overrides,
  };
}
