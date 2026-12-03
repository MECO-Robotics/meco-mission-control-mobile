import { act, renderHook } from "@testing-library/react-native";
import { useTaskEditor } from "../useTaskEditor";
import { mecoSnapshot } from "../../../data/__tests__/fixtures/mockData";
import type { Member, Project, Task, TaskDependency, WorkType } from "../../../types/domain";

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
    if (path === "/api/bootstrap") return { taskDependencies: [relation] } as T;
    return { item: task } as T;
  };
  const inputs = {
    projects, workTypes: [workType],
    mechanisms: mecoSnapshot.mechanisms, partInstances: mecoSnapshot.partInstances,
    tasks: [task], taskById: { [task.id]: task }, taskDependencies: [relation],
    members, membersById: Object.fromEntries(members.map((row) => [row.id, row])),
    subsystemsById: Object.fromEntries(mecoSnapshot.subsystems.map((row) => [row.id, row])), taskSubsystemOptions: mecoSnapshot.subsystems.map((row) => ({ id: row.id, name: row.name })),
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
    { ...ava, id: "current-owner", seasonId: project.seasonId, activeSeasonIds: [project.seasonId] },
    { ...jordan, id: "past-mentor", seasonId: "past-season", activeSeasonIds: ["past-season"] },
    { ...jordan, id: "current-mentor", seasonId: project.seasonId, activeSeasonIds: [project.seasonId] },
  ];
  const { calls, result } = setup(members, [project, otherSeasonProject]);
  act(() => result.current.openEditTaskEditor(task));
  act(() => result.current.setTaskDraft((draft) => ({
    ...draft, projectId: otherSeasonProject.id, title: "Robot work", summary: "Existing summary",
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
  expect(JSON.parse(update.init.body as string)).toMatchObject({ ownerId: "past-owner", mentorId: "past-mentor" });
});

test("a refreshed task cannot replace the editor's opening baseline after a lost PATCH reply", async () => {
  const { result, inputs, rerender } = setup();
  act(() => result.current.openEditTaskEditor(task));
  act(() => result.current.setTaskDraft(current => ({ ...current, summary: "Save from mobile" })));
  const write = jest.fn(async () => { throw new Error("Lost response"); });
  inputs.request = write;
  inputs.taskById = { [task.id]: { ...task, summary: "Later web edit" } };
  inputs.taskDependencies = [];
  rerender(undefined);
  await act(async () => result.current.saveTaskDraft());
  await act(async () => result.current.saveTaskDraft());
  expect(write).toHaveBeenCalledTimes(2);
  for (const call of write.mock.calls as unknown as [string, RequestInit][]) {
    expect(JSON.parse(call[1].body as string)).toEqual({ summary: "Save from mobile", expected: { summary: task.summary } });
  }
  expect(result.current.taskDraft.summary).toBe("Save from mobile");
  expect(result.current.taskEditorError).toContain("Lost response");
});
