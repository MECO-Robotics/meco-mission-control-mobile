import { useMemo, useRef, useState } from "react";
import type { Mechanism, PartInstance, Task, TaskDependency, Member, WorkType, Project, ResponsibleGroup } from "../../types/domain";
import type { EditorMode } from "../../ui/types";
import { STATUS_LABELS } from "../../ui/constants";
import { compareNullableDateStrings, localTodayDate } from "../../ui/helpers";
import { taskDependsOnTarget } from "../../data/taskReadiness";
import { eligibleTaskMentors, eligibleTaskOwners, getDefaultTaskPeople } from "../../data/taskPeople";
import { ApiRequestError } from "../../data/api";
import { getClientErrorMessage } from "../../app/appModel";
import { buildTaskDraft, taskWriteFields, selectTaskSubsystem, selectTaskMechanism, selectTaskPart, type TaskDraft } from "./taskDraft";

type DependencyDraft = TaskDependency extends infer Edge ? Edge extends TaskDependency ? Omit<Edge, "id" | "taskId" | "createdAt"> : never : never;
type Inputs = {
  mechanisms: Mechanism[];
  partInstances: PartInstance[];
  projects: Project[];
  workTypes: WorkType[];
  tasks: Task[];
  taskById: Record<string, Task>;
  taskDependencies: TaskDependency[];
  members: Member[];
  membersById: Record<string, Member>;
  subsystemsById: Record<string, import("../../types/domain").Subsystem>;
  responsibleGroups: ResponsibleGroup[];
  activeResponsibleGroupId: string;
  setActiveResponsibleGroupId: (groupId: string) => void;
  request: <T>(path: string, init: RequestInit) => Promise<T>;
  refresh: () => Promise<unknown>;
};

export function useTaskEditor({ mechanisms, partInstances, projects, workTypes, tasks, taskById, taskDependencies, members, membersById,
  subsystemsById, responsibleGroups, activeResponsibleGroupId, setActiveResponsibleGroupId, request, refresh }: Inputs) {
  const editorVersion = useRef(0);
  const saving = useRef(false);
  const opening = useRef<{ task: Task; draft: TaskDraft } | null>(null);
  const [taskEditorMode, setTaskEditorMode] = useState<EditorMode | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft>(buildTaskDraft());
  const [taskEditorError, setTaskEditorError] = useState<string | null>(null);
  const [taskDependencySearch, setTaskDependencySearch] = useState("");
  const selectedTaskDependencyIds = useMemo(() => taskDraft.dependencies.filter((edge) => edge.kind === "task").map((edge) => edge.refId)
    .filter((id) => taskById[id] && id !== activeTaskId), [activeTaskId, taskById, taskDraft.dependencies]);
  const selectedTaskDependencies = useMemo(() => selectedTaskDependencyIds.map((id) => taskById[id]).filter((task): task is Task => Boolean(task)), [selectedTaskDependencyIds, taskById]);
  const missingTaskDependencyIds = useMemo(() => [...new Set(taskDraft.dependencies
    .filter((edge): edge is Extract<DependencyDraft, { kind: "task" }> => edge.kind === "task" && !taskById[edge.refId])
    .map((edge) => edge.refId))], [taskById, taskDraft.dependencies]);
  const taskDependencyReadinessMessage = useMemo(() => {
    const unresolved = taskDraft.dependencies.filter((edge): edge is Extract<DependencyDraft, { kind: "task" }> => edge.kind === "task" && edge.dependencyType === "hard" && taskById[edge.refId]?.status !== edge.requiredState);
    return unresolved.length ? `Waiting on: ${unresolved.map((edge) => `${taskById[edge.refId]?.title ?? `Missing task ${edge.refId}`} (${edge.requiredState} required)`).join(", ")}.` : null;
  }, [taskDraft.dependencies, taskById]);
  const downstreamTaskDependencies = useMemo(() => !activeTaskId ? [] : tasks.filter((task) => task.id !== activeTaskId)
    .filter((task) => taskDependencies.some((edge) => edge.taskId === task.id && edge.kind === "task" && edge.refId === activeTaskId))
    .sort((a, b) => compareNullableDateStrings(a.dueDate, b.dueDate) || a.title.localeCompare(b.title)).slice(0, 6), [activeTaskId, tasks, taskDependencies]);
  const availableTaskDependencyOptions = useMemo(() => {
    const selected = new Set(selectedTaskDependencyIds);
    const search = taskDependencySearch.trim().toLowerCase();
    return tasks.filter((task) => task.id !== activeTaskId && !selected.has(task.id))
      .filter((task) => !activeTaskId || !taskDependsOnTarget(task.id, activeTaskId, taskDependencies))
      .filter((task) => !search || `${task.id} ${task.title} ${task.summary} ${STATUS_LABELS[task.status]} ${task.subsystemIds.map((id) => subsystemsById[id]?.name ?? "").join(" ")} ${task.ownerId ? membersById[task.ownerId]?.name ?? "" : ""}`.toLowerCase().includes(search))
      .sort((a, b) => compareNullableDateStrings(a.dueDate, b.dueDate) || a.title.localeCompare(b.title)).slice(0, search ? 20 : 10);
  }, [activeTaskId, membersById, selectedTaskDependencyIds, subsystemsById, taskDependencySearch, tasks, taskDependencies]);

  const subsystemsFor = (projectId: string) => Object.values(subsystemsById).filter((item) => item.projectId === projectId);
  const groupsFor = (project?: Project) => responsibleGroups.filter((group) =>
    project && !group.isArchived && group.seasonId === project.seasonId &&
    (!group.projectIds.length || group.projectIds.includes(project.id)));
  const selectedProject = projects.find((item) => item.id === taskDraft.projectId);
  const selectProject = (projectId: string) => setTaskDraft((draft) => {
    if (draft.projectId === projectId) return draft;
    const project = projects.find((item) => item.id === projectId);
    const workType = workTypes.find((item) => item.id === draft.workTypeId && item.isActive && item.projectType === project?.projectType);
    return {
      ...draft, projectId, workTypeId: workType?.id ?? "",
      manufacturingDetails: workType?.code === "manufacturing" ? draft.manufacturingDetails : null,
      responsibleGroupId: groupsFor(project).find((group) => group.id === draft.responsibleGroupId)?.id ?? "",
      workstreamIds: [], subsystemIds: [], mechanismIds: [], partInstanceIds: [],
    };
  });

  const openCreateTaskEditor = () => {
    editorVersion.current += 1;
    opening.current = null;
    const today = localTodayDate();
    const project = projects.find((item) => item.projectType === "robot") ?? projects[0];
    const subsystem = project && subsystemsFor(project.id)[0];
    const availableWorkTypes = workTypes.filter((item) => item.isActive && item.projectType === project?.projectType);
    const workType = availableWorkTypes.find((item) => item.code === "planning") ?? availableWorkTypes[0];
    const defaults = getDefaultTaskPeople(members, project?.seasonId);
    setActiveTaskId(null);
    setTaskDraft(buildTaskDraft({ projectId: project?.id ?? "", workTypeId: workType?.id ?? "", responsibleGroupId: groupsFor(project).find((group) => group.id === activeResponsibleGroupId)?.id ?? "",
      subsystemIds: subsystem ? [subsystem.id] : [], ...defaults, startDate: today, dueDate: today }));
    setTaskEditorError(null); setTaskDependencySearch(""); setTaskEditorMode("create");
  };
  const openEditTaskEditor = (task: Task) => {
    editorVersion.current += 1; setActiveTaskId(task.id);
    const draft: TaskDraft = { ...buildTaskDraft(task), dependencies: taskDependencies.filter((edge) => edge.taskId === task.id).map((edge): DependencyDraft => {
      if (edge.kind === "task") return { kind: edge.kind, refId: edge.refId, dependencyType: edge.dependencyType, requiredState: edge.requiredState };
      if (edge.kind === "milestone") return { kind: edge.kind, refId: edge.refId, dependencyType: edge.dependencyType, requiredState: edge.requiredState };
      return { kind: edge.kind, refId: edge.refId, dependencyType: edge.dependencyType, requiredCondition: edge.requiredCondition };
    }) };
    opening.current = { task, draft };
    setTaskDraft(draft);
    setTaskEditorError(null); setTaskDependencySearch(""); setTaskEditorMode("edit");
  };
  const closeTaskEditor = () => { editorVersion.current += 1; setTaskEditorMode(null); setActiveTaskId(null); setTaskEditorError(null); setTaskDependencySearch(""); };
  const addTaskDependency = (id: string) => setTaskDraft((current) => {
    if (id === activeTaskId || (activeTaskId && taskDependsOnTarget(id, activeTaskId, taskDependencies)) || current.dependencies.some((edge) => edge.kind === "task" && edge.refId === id)) return current;
    return { ...current, dependencies: [...current.dependencies, { kind: "task", refId: id, requiredState: "complete", dependencyType: "hard" }] };
  });
  const removeTaskDependency = (id: string) => setTaskDraft((current) => ({ ...current, dependencies: current.dependencies.filter((edge) => edge.kind !== "task" || edge.refId !== id) }));
  const selectSubsystem = (id: string) => setTaskDraft((draft) => selectTaskSubsystem(draft, id, mechanisms, partInstances));
  const selectMechanism = (id: string) => setTaskDraft((draft) => selectTaskMechanism(draft, id, partInstances));
  const selectPart = (id: string) => setTaskDraft((draft) => selectTaskPart(draft, id));

  const saveTaskDraft = async () => {
    if (saving.current) return;
    const version = editorVersion.current;
    const assertCurrent = () => { if (editorVersion.current !== version) throw new Error("The task editor changed during save."); };
    const isEdit = taskEditorMode === "edit" && activeTaskId;
    const initial = isEdit ? opening.current : null;
    const existingTask = initial?.task ?? (isEdit ? taskById[activeTaskId] : null);
    const projectSeasonId = projects.find((project) => project.id === taskDraft.projectId)?.seasonId;
    const taskOwners = eligibleTaskOwners(members, projectSeasonId);
    const taskMentors = eligibleTaskMentors(members, projectSeasonId);
    const dependencyRefs = taskDraft.dependencies.filter((edge) => edge.kind === "task").map((edge) => edge.refId).filter((id) => taskById[id] && id !== activeTaskId);
    const title = taskDraft.title.trim(); const summary = taskDraft.summary.trim(); const estimatedHours = Number(taskDraft.estimatedHours);
    const missing = [!title ? "title" : null, !summary ? "summary" : null, !projects.some((project) => project.id === taskDraft.projectId) ? "project" : null, !taskDraft.workTypeId ? "work type" : null,
      !taskDraft.ownerId ? "owner" : null, !Number.isFinite(estimatedHours) || estimatedHours < 0 ? "estimated hours" : null].filter((field): field is string => Boolean(field));
    if (missing.length) { setTaskEditorError(`Add ${missing.join(", ")} before saving this work item.`); return; }
    if (!taskOwners.some((member) => member.id === taskDraft.ownerId) ||
      (taskDraft.mentorId !== "" && !taskMentors.some((member) => member.id === taskDraft.mentorId))) {
      setTaskEditorError("Choose an owner and any mentor from the selected project's season before saving this work item.");
      return;
    }
    if (activeTaskId) {
      const circular = dependencyRefs.filter((id) => taskDependsOnTarget(id, activeTaskId, taskDependencies));
      if (circular.length) { setTaskEditorError(`Remove circular dependencies before saving: ${circular.map((id) => taskById[id]?.title ?? id).join(", ")}.`); return; }
    }
    setTaskEditorError(null);
    const fields = taskWriteFields(taskDraft, existingTask);
    let payload: object = fields;
    if (initial && activeTaskId) {
      const original = taskWriteFields(initial.draft, initial.task);
      const changed = Object.entries(fields).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(original[key as keyof typeof original]));
      const expected = Object.fromEntries(changed.map(([key]) => [key, initial.task[key as keyof Task] ?? null]));
      const edges = (draft: TaskDraft) => draft.dependencies.map(edge => ({ ...edge, taskId: activeTaskId }));
      payload = { ...Object.fromEntries(changed), expected,
        ...(JSON.stringify(initial.draft.dependencies) === JSON.stringify(taskDraft.dependencies) ? {} :
          { dependencyEdit: { before: edges(initial.draft), after: edges(taskDraft) } }),
      };
    }
    saving.current = true;
    try {
      const response = await request<{ item: Task }>(isEdit ? `/api/tasks/${activeTaskId}` : "/api/tasks", { method: isEdit ? "PATCH" : "POST", body: JSON.stringify(payload) });
      assertCurrent(); const taskId = response.item.id; setActiveTaskId(taskId); setTaskEditorMode("edit");
      if (!initial) {
        const { taskDependencies: currentEdges } = await request<{ taskDependencies: TaskDependency[] }>("/api/bootstrap", {}); assertCurrent();
        const current = currentEdges.filter((edge) => edge.taskId === taskId);
        const same = (a: DependencyDraft, b: DependencyDraft) => JSON.stringify(a) === JSON.stringify(b);
        for (const edge of current) {
          const { id: _id, taskId: _taskId, createdAt: _createdAt, ...value } = edge;
          if (!taskDraft.dependencies.some((desired) => same(value as DependencyDraft, desired))) { assertCurrent(); await request(`/api/task-dependencies/${edge.id}`, { method: "DELETE" }); }
        }
        for (const edge of taskDraft.dependencies) {
          if (!current.some((existing) => { const { id: _id, taskId: _taskId, createdAt: _createdAt, ...value } = existing; return same(value as DependencyDraft, edge); })) {
            assertCurrent(); await request("/api/task-dependencies", { method: "POST", body: JSON.stringify({ ...edge, taskId }) });
          }
        }
      }
      await refresh(); assertCurrent();
      if (taskDraft.responsibleGroupId) setActiveResponsibleGroupId(taskDraft.responsibleGroupId);
      closeTaskEditor();
    } catch (error) {
      if (editorVersion.current === version) {
        const conflict = error instanceof ApiRequestError && error.status === 409;
        setTaskEditorError(conflict ? getClientErrorMessage(error) : `Work item save incomplete: ${getClientErrorMessage(error)}. Review and retry.`);
        if (conflict) await refresh().catch(() => undefined);
      }
    } finally { saving.current = false; }
  };

  const deleteTaskDraft = async () => {
    if (!activeTaskId) return;
    const version = editorVersion.current;
    try { await request(`/api/tasks/${activeTaskId}`, { method: "DELETE" }); await refresh(); if (editorVersion.current === version) closeTaskEditor(); }
    catch (error) { if (editorVersion.current === version) setTaskEditorError(getClientErrorMessage(error)); }
  };

  return { selectProject, subsystemOptions: subsystemsFor(taskDraft.projectId), responsibleGroupOptions: groupsFor(selectedProject),
    selectSubsystem, selectMechanism, selectPart, taskDraft, taskEditorError, taskEditorMode, taskDependencySearch, setTaskDependencySearch, setTaskDraft,
    availableTaskDependencyOptions, downstreamTaskDependencies, selectedTaskDependencies, missingTaskDependencyIds, taskDependencyReadinessMessage, openCreateTaskEditor, openEditTaskEditor,
    closeTaskEditor, addTaskDependency, removeTaskDependency, saveTaskDraft, deleteTaskDraft };
}
