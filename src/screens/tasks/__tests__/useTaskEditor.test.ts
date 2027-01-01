import { act, renderHook } from "@testing-library/react-native";
import { selectScheduleLink } from "../taskDraft";
import { useTaskEditor } from "../useTaskEditor";
import { mecoSnapshot } from "../../../data/__tests__/fixtures/mockData";
import type { Member, Project, Task, TaskDependency, WorkType } from "../../../types/domain";

jest.mock("expo-crypto", () => ({ ...jest.requireActual("expo-crypto"), randomUUID: () => jest.requireActual("node:crypto").randomUUID() }));

const project: Project = { id: "robot-project", teamId: "team", seasonId: "season-2026", name: "Robot", projectType: "robot", description: "", status: "active" };
const workType: WorkType = { id: "robot-planning", projectType: "robot", code: "planning", name: "Planning", isActive: true };
const task: Task = {
  id: "robot-task", projectId: project.id, workTypeId: workType.id, responsibleGroupId: "robot-build", workstreamIds: [], title: "Robot work", summary: "",
  subsystemIds: [], mechanismIds: [], partInstanceIds: [], scheduleRefs: [], requestedById: "ava", ownerId: "ava", assigneeIds: [], mentorId: "jordan",
  startDate: "2026-09-01", dueDate: "2026-09-10", priority: "medium", status: "not-started", checklistItems: [], estimatedHours: 1, actualHours: 0,
  requiresDocumentation: false, manufacturingDetails: null,
};

function setup(members: Member[] = mecoSnapshot.members, projects: Project[] = [project]) {
  const relation: TaskDependency = { id: "edge", taskId: task.id, kind: "part-instance", refId: "part", requiredCondition: { kind: "physical-location", value: "stock" }, dependencyType: "soft", createdAt: "2026-09-08" };
  const calls: { path: string; init: RequestInit }[] = [];
  const request = async <T,>(path: string, init: RequestInit): Promise<T> => {
    calls.push({ path, init });
    return { item: task } as T;
  };
  const inputs = {
    projects, workTypes: [workType],
    mechanisms: mecoSnapshot.mechanisms, partInstances: mecoSnapshot.partInstances,
    tasks: [task], taskById: { [task.id]: task }, taskDependencies: [relation] as TaskDependency[],
    members, membersById: Object.fromEntries(members.map((row) => [row.id, row])),
    subsystemsById: Object.fromEntries(mecoSnapshot.subsystems.map((row) => [row.id, row])), responsibleGroups: mecoSnapshot.responsibleGroups,
    activeResponsibleGroupId: "robot-build", setActiveResponsibleGroupId: jest.fn(), request, refresh: jest.fn(async () => undefined),
  };
  return { calls, inputs, ...renderHook(() => useTaskEditor(inputs)) };
}

test("saving after a project change rejects stale people until eligible current-season members are selected", async () => {
  const otherSeasonProject: Project = { ...project, id: "past-robot-project", seasonId: "past-season" };
  const ava = mecoSnapshot.members.find((member) => member.id === "ava")!;
  const jordan = mecoSnapshot.members.find((member) => member.id === "jordan")!;
  const members: Member[] = [
    { ...ava, id: "past-owner", seasonId: "past-season", activeSeasonIds: ["past-season"] },
    { ...ava, id: "returning", seasonId: project.seasonId, activeSeasonIds: [project.seasonId, otherSeasonProject.seasonId] },
    { ...ava, id: "current-owner", seasonId: project.seasonId, activeSeasonIds: [project.seasonId] },
    { ...jordan, id: "past-mentor", seasonId: "past-season", activeSeasonIds: ["past-season"] },
    { ...jordan, id: "current-mentor", seasonId: project.seasonId, activeSeasonIds: [project.seasonId] },
  ];
  const { calls, result, inputs, rerender } = setup(members, [project, otherSeasonProject]);
  const subsystem = mecoSnapshot.subsystems[0];
  inputs.subsystemsById = {
    past: { ...subsystem, id: "past", projectId: otherSeasonProject.id },
    current: { ...subsystem, id: "current", projectId: project.id },
  };
  rerender(undefined);
  act(() => result.current.openCreateTaskEditor());
  expect(result.current.taskDraft.subsystemIds).toEqual(["current"]);
  act(() => result.current.openEditTaskEditor({
    ...task, checklistItems: ["Cut, drill", "Check fit"], assigneeIds: ["current-owner", "returning"], subsystemIds: ["current"], mechanismIds: ["arm"], partInstanceIds: ["p1", "p2"], workstreamIds: ["current-stream"],
  }));
  expect(result.current.taskDraft.checklistItemsText).toBe("Cut, drill\nCheck fit");
  act(() => result.current.selectProject(project.id));
  expect(result.current.taskDraft.partInstanceIds).toEqual(["p1", "p2"]);
  act(() => result.current.selectProject(otherSeasonProject.id));
  expect(result.current.taskDraft).toMatchObject({
    subsystemIds: [], mechanismIds: [], partInstanceIds: [], workstreamIds: [], responsibleGroupId: "",
  });
  expect(result.current.subsystemOptions.map((item) => item.id)).toEqual(["past"]);
  act(() => result.current.selectSubsystem("past"));
  act(() => result.current.setTaskDraft((draft) => ({
    ...draft, title: "Robot work", summary: "", checklistItemsText: "Cut, drill\r\nCheck fit\n\n Check fit ",
    ownerId: "current-owner", mentorId: "current-mentor",
  })));

  await act(async () => result.current.saveTaskDraft());
  expect(result.current.taskEditorError).toMatch(/selected project's season/i);
  expect(calls).toHaveLength(0);

  act(() => result.current.setTaskDraft((draft) => ({ ...draft, ownerId: "past-owner", mentorId: "past-mentor" })));
  await act(async () => result.current.saveTaskDraft());
  expect(result.current.taskEditorError).toBeNull();
  const update = calls.find((call) => call.path === `/api/tasks/${task.id}`)!;
  expect(update).toBeTruthy();
  expect(JSON.parse(update.init.body as string)).toMatchObject({
    ownerId: "past-owner", mentorId: "past-mentor", projectId: otherSeasonProject.id, assigneeIds: ["returning"],
    checklistItems: ["Cut, drill", "Check fit", "Check fit"],
    subsystemIds: ["past"], mechanismIds: [], partInstanceIds: [], workstreamIds: [],
  });
});

test("a lost PATCH keeps its opening baseline and replays before undoing fields and dependencies", async () => {
  const { result, inputs, rerender } = setup();
  const partInstanceIds = inputs.partInstances.filter((part) =>
    part.location.kind === "installed" && part.location.mechanismId === "swerve-module"
  ).map((part) => part.id);
  expect(partInstanceIds).toHaveLength(2);
  const intake = inputs.partInstances.find(part => part.intendedMechanismId === "intake-roller")!;
  const spare = { ...inputs.partInstances.find(part => part.id === partInstanceIds[0])!, id: "spare" };
  const direct = { ...spare, id: "direct", location: { kind: "installed" as const, subsystemId: "drive", mechanismId: null } };
  inputs.partInstances = [...inputs.partInstances, spare, direct];
  const advisory: TaskDependency = {
    id: "advisory", taskId: task.id, kind: "task", refId: "shared", requiredState: "in-progress", dependencyType: "soft", createdAt: "2026-09-08",
  };
  inputs.taskDependencies.push(advisory, { ...advisory, id: "required", dependencyType: "hard", requiredState: "complete" });
  inputs.taskById.shared = { ...task, id: "shared" };
  rerender(undefined);
  const original = {
    ...task, summary: "Original summary", subsystemIds: ["drive", "manipulator"], mechanismIds: ["intake-roller", "swerve-module"],
    partInstanceIds: [intake.id, ...partInstanceIds],
    scheduleRefs: [{ kind: "event" as const, id: "same" }, { kind: "meeting" as const, id: "same" }],
  };
  act(() => result.current.openEditTaskEditor(original));
  act(() => result.current.selectMechanism(""));
  act(() => result.current.selectPart(direct.id));
  expect(result.current.taskDraft.partInstanceIds).toEqual([intake.id, direct.id]);
  act(() => result.current.openEditTaskEditor(original));
  expect(result.current.targets.mechanism?.id).toBe("swerve-module");
  expect(result.current.targets.part?.id).toBe(partInstanceIds[0]);
  act(() => result.current.selectMechanism("power-distribution"));
  expect(result.current.taskDraft.mechanismIds).toEqual(["intake-roller", "power-distribution"]);
  expect(result.current.taskDraft.partInstanceIds).toEqual([intake.id]);
  act(() => result.current.openEditTaskEditor(original));
  act(() => result.current.selectPart(spare.id));
  const corrected = [intake.id, spare.id, partInstanceIds[1]];
  expect(result.current.taskDraft.partInstanceIds).toEqual(corrected);
  act(() => result.current.setTaskDraft(current => ({
    ...selectScheduleLink(current, "milestone:same"), summary: "Save from mobile",
  })));
  const dependency = { taskId: task.id, kind: "task", refId: "prerequisite", requiredState: "complete", dependencyType: "hard" };
  const existing = result.current.taskDraft.dependencies.map(edge => ({ ...edge, taskId: task.id }));
  act(() => result.current.addTaskDependency(dependency.refId));
  const write = jest.fn(async () => { throw new Error("Lost response"); });
  inputs.request = write;
  inputs.taskById = { [task.id]: { ...task, summary: "Later web edit" } };
  inputs.taskDependencies = [];
  rerender(undefined);
  await act(async () => result.current.saveTaskDraft());
  await act(async () => result.current.saveTaskDraft());
  expect(write).toHaveBeenCalledTimes(2);
  for (const call of write.mock.calls as unknown as [string, RequestInit][]) {
    expect(JSON.parse(call[1].body as string)).toEqual({
      summary: "Save from mobile", partInstanceIds: corrected,
      scheduleRefs: [{ kind: "milestone", id: "same" }, { kind: "meeting", id: "same" }],
      dependencyEdit: { before: existing, after: [...existing, dependency] },
      expected: { summary: original.summary, partInstanceIds: original.partInstanceIds, scheduleRefs: original.scheduleRefs },
    });
  }
  expect(result.current.taskDraft.summary).toBe("Save from mobile");
  expect(result.current.taskEditorError).toContain("Lost response");
  const selected = result.current.selectedTaskDependencies;
  expect(selected.map(({ edge }) => edge.refId)).toEqual(["shared", "shared", "prerequisite"]);
  act(() => {
    result.current.removeDependency(selected[2].edge);
    result.current.removeDependency(selected[1].edge);
    result.current.setTaskDraft(current => ({ ...current, summary: original.summary }));
  });
  const confirmed: RequestInit[] = [];
  inputs.request = async <T,>(_path: string, init: RequestInit) => {
    confirmed.push(init);
    return { item: task } as T;
  };
  rerender(undefined);
  await act(async () => result.current.saveTaskDraft());
  expect(confirmed).toHaveLength(2);
  expect(confirmed[0]).toEqual((write.mock.calls as unknown as [string, RequestInit][])[0][1]);
  expect(JSON.parse(confirmed[1].body as string)).toEqual({
    summary: original.summary, expected: { summary: "Save from mobile" },
    dependencyEdit: { before: [...existing, dependency], after: existing.filter(edge => edge.dependencyType === "soft") },
  });
  expect(result.current.taskEditorMode).toBeNull();
});
