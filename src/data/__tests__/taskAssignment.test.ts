import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { ApiRequestError } from "../api";
import {
  claimTaskRequest,
  getDefaultWorkLogParticipantIds,
  getTaskAssignmentConflict,
  getTaskAssignmentConflictMessage,
  getTaskAssignmentState,
  getTaskStartActionLabel,
  reassignTaskRequest,
  releaseTaskRequest,
} from "../taskAssignment";
import type { Member, Task } from "../../types/domain";
import { makeMember, makeTask } from "./fixtures/factories";

const student: Member = makeMember({ id: "ava", name: "Ava Chen", role: "student" });
const otherStudent: Member = makeMember({ id: "lucas", name: "Lucas Brooks", role: "student" });
const mentor: Member = makeMember({ id: "jordan", name: "Jordan Lee", role: "mentor" });
const external: Member = makeMember({ id: "sam", name: "Sam Rivera", role: "external" });

const baseTask: Task = makeTask({
  id: "task-1",
  title: "Wire launcher",
  summary: "Add wiring.",
  workTypeId: "electrical-wiring", subsystemIds: ["controls"],
  ownerId: null,
  mentorId: mentor.id,
  dueDate: "2026-06-10",
  priority: "high",
  status: "not-started",
  estimatedHours: 2,
  actualHours: 0,
});

const membersById = {
  [student.id]: student,
  [otherStudent.id]: otherStudent,
  [mentor.id]: mentor,
};

describe("task assignment state", () => {
  it("lets a student claim and start an unowned ready task", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: student,
      task: baseTask,
    });

    expect(state.canClaim).toBe(true);
    expect(state.canStartWork).toBe(true);
    expect(state.canRelease).toBe(false);
  });

  it("lets a student explicitly start an unrecorded source task", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: false,
      membersById,
      signedInMember: student,
      task: { ...baseTask, status: "unrecorded" },
    });

    expect(state.canClaim).toBe(true);
    expect(state.canStartWork).toBe(true);
  });

  it("lets the current owner release and start work", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: student,
      task: { ...baseTask, ownerId: student.id },
    });

    expect(state.canClaim).toBe(false);
    expect(state.canRelease).toBe(true);
    expect(state.canStartWork).toBe(true);
    expect(state.isClaimedByCurrentMember).toBe(true);
  });

  it("shows claimed-by-other state without student start controls", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: student,
      task: { ...baseTask, ownerId: otherStudent.id },
    });

    expect(state.canClaim).toBe(false);
    expect(state.canRelease).toBe(false);
    expect(state.canStartWork).toBe(false);
    expect(state.isClaimedByOtherMember).toBe(true);
    expect(state.ownerName).toBe("Lucas Brooks");
  });

  it("does not expose claim or start controls without a matched signed-in roster member", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: null,
      task: baseTask,
    });

    expect(state.canClaim).toBe(false);
    expect(state.canStartWork).toBe(false);
  });

  it("does not expose claim or start controls for non task-owning roles", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: external,
      task: baseTask,
    });

    expect(state.canClaim).toBe(false);
    expect(state.canStartWork).toBe(false);
  });

  it("does not expose start controls while the server reports a dependency block", () => {
    const blockedState = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: student,
      task: { ...baseTask, isBlocked: true, ownerId: student.id },
    });
    const dependencyState = getTaskAssignmentState({
      canReassignTasks: false,

      membersById,
      signedInMember: student,
      task: { ...baseTask, isBlocked: true, isWaitingOnDependency: true, ownerId: student.id },
    });

    expect(blockedState.canStartWork).toBe(false);
    expect(dependencyState.canStartWork).toBe(false);
  });

  it("lets mentors reassign claimed tasks", () => {
    const state = getTaskAssignmentState({
      canReassignTasks: true,

      membersById,
      signedInMember: mentor,
      task: { ...baseTask, ownerId: student.id },
    });

    expect(state.canReassign).toBe(true);
    expect(state.canRelease).toBe(true);
  });
});

describe("task assignment action labels", () => {
  it("makes the claim-only and claim-with-worklog paths distinct", () => {
    expect(getTaskStartActionLabel(baseTask)).toBe("Claim + log work");
    expect(getTaskStartActionLabel({ ...baseTask, ownerId: student.id })).toBe(
      "Start work",
    );
  });
});

describe("task assignment conflict handling", () => {
  it("maps already-claimed conflicts into user-facing copy", () => {
    const error = new ApiRequestError("Task already claimed.", 409, {
      code: "task_already_claimed",
      ownerId: otherStudent.id,
      taskId: baseTask.id,
    });

    const conflict = getTaskAssignmentConflict(error);

    expect(conflict).toMatchObject({
      code: "task_already_claimed",
      ownerId: otherStudent.id,
      taskId: baseTask.id,
    });
    expect(getTaskAssignmentConflictMessage(conflict!, membersById)).toBe(
      "Already claimed by Lucas Brooks. The task list has been refreshed.",
    );
    expect(getTaskAssignmentConflictMessage(conflict!, membersById, false)).toBe(
      "Already claimed by Lucas Brooks. Refresh failed; pull to refresh before trying again.",
    );
  });
});

describe("task assignment requests", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockFetchResponse(response: Response) {
    return jest.spyOn(global, "fetch").mockResolvedValue(response);
  }

  function mockAssignmentResponse() {
    mockFetchResponse({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ item: baseTask }),
    } as unknown as Response);
  }

  it("posts claim-only and claim-with-start payloads", async () => {
    mockAssignmentResponse();

    await claimTaskRequest("https://api.example.test", baseTask.id, false, "token");
    await claimTaskRequest("https://api.example.test", baseTask.id, true, "token");

    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      "https://api.example.test/api/tasks/task-1/claim",
      expect.objectContaining({
        body: JSON.stringify({ start: false }),
        method: "POST",
      }),
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      "https://api.example.test/api/tasks/task-1/claim",
      expect.objectContaining({
        body: JSON.stringify({ start: true }),
        method: "POST",
      }),
    );
  });

  it("posts release and mentor reassign requests", async () => {
    mockAssignmentResponse();

    await releaseTaskRequest("https://api.example.test", baseTask.id, "token");
    await reassignTaskRequest(
      "https://api.example.test",
      baseTask.id,
      otherStudent.id,
      "token",
    );

    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      "https://api.example.test/api/tasks/task-1/release",
      expect.objectContaining({ method: "POST" }),
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      "https://api.example.test/api/tasks/task-1/reassign",
      expect.objectContaining({
        body: JSON.stringify({ ownerId: otherStudent.id }),
        method: "POST",
      }),
    );
  });

  it("surfaces an already-claimed conflict from the claim endpoint", async () => {
    mockFetchResponse({
      ok: false,
      status: 409,
      text: async () =>
        JSON.stringify({
          code: "task_already_claimed",
          message: "Task already claimed.",
          ownerId: otherStudent.id,
          taskId: baseTask.id,
        }),
    } as unknown as Response);

    await expect(
      claimTaskRequest("https://api.example.test", baseTask.id, true, "token"),
    ).rejects.toMatchObject({
      body: expect.objectContaining({
        code: "task_already_claimed",
        ownerId: otherStudent.id,
        taskId: baseTask.id,
      }),
      status: 409,
    });
  });
});

describe("worklog participant defaults", () => {
  it("prefills work logs only for a matched member", () => {
    expect(getDefaultWorkLogParticipantIds(otherStudent)).toEqual([
      otherStudent.id,
    ]);
    expect(getDefaultWorkLogParticipantIds(null)).toEqual([]);
  });
});
