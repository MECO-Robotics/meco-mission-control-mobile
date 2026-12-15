import { randomUUID } from "expo-crypto";
import { useMemo, useRef, useState } from "react";
import type { Mechanism, PartInstance, Task, TaskDependency, Member, WorkType, Project, ResponsibleGroup } from "../../types/domain";
import type { EditorMode } from "../../ui/types";
import { STATUS_LABELS } from "../../ui/constants";
import { compareNullableDateStrings, localTodayDate } from "../../ui/helpers";
import { hardDependentsOf } from "../../data/taskReadiness";
import { eligibleTaskMentors, eligibleTaskOwners, getDefaultTaskPeople, isMemberInProjectSeason } from "../../data/taskPeople";
import { ApiRequestError } from "../../data/api";
import { getClientErrorMessage } from "../../app/appModel";
import { buildTaskDraft, taskWriteFields, taskEditPatch, type TaskEditBaseline, type TaskDependencyDraft, selectTaskSubsystem, selectTaskMechanism, selectTaskPart, taskTargetSelection, type TaskDraft } from "./taskDraft";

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
  const saving = useRef<number | null>(null);
  const opening = useRef<(({ operationId: string } | TaskEditBaseline) & { submitted?: TaskDraft }) | null>(null);
  const [taskEditorMode, setTaskEditorMode] = useState<EditorMode | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [taskDraft, setTaskDraft] = useState<TaskDraft>(buildTaskDraft());
  const [taskEditorError, setTaskEditorError] = useState<string | null>(null);
  const [taskDependencySearch, setTaskDependencySearch] = useState("");
  const excluded = useMemo(() => hardDependentsOf(activeTaskId, taskDependencies), [activeTaskId, taskDependencies]);
  const selectedTaskDependencyIds = useMemo(() => taskDraft.dependencies.filter((edge) => edge.kind === "task").map((edge) => edge.refId)
    .filter((id) => taskById[id] && id !== activeTaskId), [activeTaskId, taskById, taskDraft.dependencies]);
  const selectedTaskDependencies = useMemo(() => selectedTaskDependencyIds.map((id) => taskById[id]).filter((task): task is Task => Boolean(task)), [selectedTaskDependencyIds, taskById]);
  const missingTaskDependencyIds = useMemo(() => [...new Set(taskDraft.dependencies
    .filter((edge): edge is Extract<TaskDependencyDraft, { kind: "task" }> => edge.kind === "task" && !taskById[edge.refId])
    .map((edge) => edge.refId))], [taskById, taskDraft.dependencies]);
  const taskDependencyReadinessMessage = useMemo(() => {
    const unresolved = taskDraft.dependencies.filter((edge): edge is Extract<TaskDependencyDraft, { kind: "task" }> => edge.kind === "task" && edge.dependencyType === "hard" && taskById[edge.refId]?.status !== edge.requiredState);
    return unresolved.length ? `Waiting on: ${unresolved.map((edge) => `${taskById[edge.refId]?.title ?? `Missing task ${edge.refId}`} (${edge.requiredState} required)`).join(", ")}.` : null;
  }, [taskDraft.dependencies, taskById]);
  const downstreamTaskDependencies = useMemo(() => !activeTaskId ? [] : tasks.filter((task) => task.id !== activeTaskId)
    .filter((task) => taskDependencies.some((edge) => edge.taskId === task.id && edge.kind === "task" && edge.refId === activeTaskId))
    .sort((a, b) => compareNullableDateStrings(a.dueDate, b.dueDate) || a.title.localeCompare(b.title)).slice(0, 6), [activeTaskId, tasks, taskDependencies]);
  const availableTaskDependencyOptions = useMemo(() => {
    const selected = new Set(selectedTaskDependencyIds);
    const search = taskDependencySearch.trim().toLowerCase();
    return tasks.filter((task) => !excluded.has(task.id) && !selected.has(task.id))
      .filter((task) => !search || `${task.id} ${task.title} ${task.summary} ${STATUS_LABELS[task.status]} ${task.subsystemIds.map((id) => subsystemsById[id]?.name ?? "").join(" ")} ${task.ownerId ? membersById[task.ownerId]?.name ?? "" : ""}`.toLowerCase().includes(search))
      .sort((a, b) => compareNullableDateStrings(a.dueDate, b.dueDate) || a.title.localeCompare(b.title)).slice(0, search ? 20 : 10);
  }, [excluded, membersById, selectedTaskDependencyIds, subsystemsById, taskDependencySearch, tasks]);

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
      assigneeIds: draft.assigneeIds.filter(id => isMemberInProjectSeason(membersById[id], project?.seasonId)),
      manufacturingDetails: workType?.code === "manufacturing" ? draft.manufacturingDetails : null,
      responsibleGroupId: groupsFor(project).find((group) => group.id === draft.responsibleGroupId)?.id ?? "",
      workstreamIds: [], subsystemIds: [], mechanismIds: [], partInstanceIds: [],
    };
  });

  const openCreateTaskEditor = () => {
    editorVersion.current += 1;
    opening.current = { operationId: randomUUID() };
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
    const draft: TaskDraft = { ...buildTaskDraft(task), dependencies: taskDependencies.filter((edge) => edge.taskId === task.id).map((edge): TaskDependencyDraft => {
      if (edge.kind === "task") return { kind: edge.kind, refId: edge.refId, dependencyType: edge.dependencyType, requiredState: edge.requiredState };
      if (edge.kind === "milestone") return { kind: edge.kind, refId: edge.refId, dependencyType: edge.dependencyType, requiredState: edge.requiredState };
      return { kind: edge.kind, refId: edge.refId, dependencyType: edge.dependencyType, requiredCondition: edge.requiredCondition };
    }) };
    opening.current = { taskId: task.id, task, draft };
    setTaskDraft(draft);
    setTaskEditorError(null); setTaskDependencySearch(""); setTaskEditorMode("edit");
  };
  const closeTaskEditor = () => { editorVersion.current += 1; setTaskEditorMode(null); setActiveTaskId(null); setTaskEditorError(null); setTaskDependencySearch(""); };
  const addDependency = (edge: TaskDependencyDraft) => setTaskDraft(current => {
    if (!edge.refId || (edge.kind === "task" && excluded.has(edge.refId))) return current;
    if (current.dependencies.some(item => item.kind === edge.kind && item.refId === edge.refId)) return current;
    return { ...current, dependencies: [...current.dependencies, edge] };
  });
  const addTaskDependency = (refId: string) => addDependency({ kind: "task", refId, requiredState: "complete", dependencyType: "hard" });
  const removeDependency = (edge: TaskDependencyDraft) => setTaskDraft(current => ({
    ...current, dependencies: current.dependencies.filter(item => item !== edge),
  }));
  const removeTaskDependency = (id: string) => setTaskDraft((current) => ({ ...current, dependencies: current.dependencies.filter((edge) => edge.kind !== "task" || edge.refId !== id) }));
  const selectSubsystem = (id: string) => setTaskDraft((draft) => selectTaskSubsystem(draft, id, mechanisms, partInstances));
  const selectMechanism = (id: string) => setTaskDraft((draft) => selectTaskMechanism(draft, id, mechanisms, partInstances));
  const selectPart = (id: string) => setTaskDraft((draft) => selectTaskPart(draft, id, mechanisms, partInstances));

  const saveTaskDraft = async () => {
    if (saving.current === editorVersion.current || !taskEditorMode || !opening.current) return;
    const version = editorVersion.current;
    const assertCurrent = () => { if (editorVersion.current !== version) throw new Error("The task editor changed during save."); };
    const projectSeasonId = selectedProject?.seasonId;
    const taskOwners = eligibleTaskOwners(members, projectSeasonId);
    const taskMentors = eligibleTaskMentors(members, projectSeasonId);
    const title = taskDraft.title.trim(); const summary = taskDraft.summary.trim(); const estimatedHours = Number(taskDraft.estimatedHours);
    const missing = [!title ? "title" : null, !summary ? "summary" : null, !selectedProject ? "project" : null, !taskDraft.workTypeId ? "work type" : null,
      !Number.isFinite(estimatedHours) || estimatedHours < 0 ? "estimated hours" : null].filter((field): field is string => Boolean(field));
    if (missing.length) { setTaskEditorError(`Add ${missing.join(", ")} before saving this work item.`); return; }
    if (title.length < 3 || summary.length < 3) {
      setTaskEditorError("Enter at least 3 characters each for the title and summary.");
      return;
    }
    if ((taskDraft.ownerId !== "" && !taskOwners.some((member) => member.id === taskDraft.ownerId)) ||
      (taskDraft.mentorId !== "" && !taskMentors.some((member) => member.id === taskDraft.mentorId))) {
      setTaskEditorError("Choose any assigned owner and mentor from the selected project's season before saving this work item.");
      return;
    }
    const details = taskDraft.manufacturingDetails;
    if (details?.part.kind === "provisional" && (!details.part.partNumber.trim() || !details.part.revision.trim())) {
      setTaskEditorError("Enter the provisional part number and revision.");
      return;
    }
    if (details?.material.kind === "specified-material" && !details.material.name.trim()) {
      setTaskEditorError("Select a material or enter its specification.");
      return;
    }
    if (activeTaskId) {
      const circular = taskDraft.dependencies
        .filter(edge => edge.kind === "task" && edge.dependencyType === "hard" && excluded.has(edge.refId))
        .map(edge => edge.refId);
      if (circular.length) { setTaskEditorError(`Remove circular dependencies before saving: ${circular.map((id) => taskById[id]?.title ?? id).join(", ")}.`); return; }
    }
    setTaskEditorError(null);
    saving.current = version;
    try {
      if ("operationId" in opening.current) {
        const pending = opening.current;
        if (!pending.submitted && taskDraft.status === "complete") {
          setTaskEditorError("Save this task before marking it complete.");
          return;
        }
        const submitted = pending.submitted ??= taskDraft;
        const { item } = await request<{ item: Task }>("/api/tasks", {
          method: "POST", body: JSON.stringify({ ...taskWriteFields(submitted, null), operationId: pending.operationId }),
        });
        assertCurrent();
        if (!item?.id) throw new Error("No task ID received");
        // Creation commits the fields only. Retry a lost dependency reply against that baseline.
        opening.current = { taskId: item.id, task: null, draft: { ...submitted, dependencies: [] } };
        setActiveTaskId(item.id);
        setTaskEditorMode("edit");
      }
      // Confirm an uncertain PATCH before diffing later edits, including undoing that PATCH.
      const edit = opening.current;
      const submit = async (draft: TaskDraft) => {
        const patch = taskEditPatch(edit, draft);
        if (!patch) return;
        edit.submitted = draft;
        await request(`/api/tasks/${edit.taskId}`, { method: "PATCH", body: patch.body });
        assertCurrent();
        Object.assign(edit, patch.acknowledged);
        delete edit.submitted;
      };
      if (edit.submitted) await submit(edit.submitted);
      await submit(taskDraft);
      await refresh(); assertCurrent();
      if (taskDraft.responsibleGroupId) setActiveResponsibleGroupId(taskDraft.responsibleGroupId);
      closeTaskEditor();
    } catch (error) {
      if (editorVersion.current === version) {
        if (error instanceof ApiRequestError && (error.status === 400 || error.status === 409)) {
          delete opening.current.submitted;
        }
        const conflict = error instanceof ApiRequestError && error.status === 409;
        setTaskEditorError(conflict ? getClientErrorMessage(error) : `Work item save incomplete: ${getClientErrorMessage(error)}. Review and retry.`);
        if (conflict) await refresh().catch(() => undefined);
      }
    } finally { if (saving.current === version) saving.current = null; }
  };

  const deleteTaskDraft = async () => {
    const version = editorVersion.current;
    if (!activeTaskId || saving.current === version) return;
    saving.current = version;
    try {
      await request(`/api/tasks/${activeTaskId}`, { method: "DELETE" });
      if (editorVersion.current !== version) return;
      await refresh();
      if (editorVersion.current === version) closeTaskEditor();
    } catch (error) {
      if (editorVersion.current === version) setTaskEditorError(getClientErrorMessage(error));
    } finally {
      if (saving.current === version) saving.current = null;
    }
  };

  return { targets: taskTargetSelection(taskDraft, mechanisms, partInstances), selectProject, subsystemOptions: subsystemsFor(taskDraft.projectId), responsibleGroupOptions: groupsFor(selectedProject),
    selectSubsystem, selectMechanism, selectPart, taskDraft, taskEditorError, taskEditorMode, taskDependencySearch, setTaskDependencySearch, setTaskDraft,
    availableTaskDependencyOptions, downstreamTaskDependencies, selectedTaskDependencies, missingTaskDependencyIds, taskDependencyReadinessMessage, openCreateTaskEditor, openEditTaskEditor,
    closeTaskEditor, addDependency, removeDependency, addTaskDependency, removeTaskDependency, saveTaskDraft, deleteTaskDraft };
}
