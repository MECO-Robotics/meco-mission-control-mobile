import { Callout } from "../../ui/Callout";
import { useState } from "react";
import type { useTaskEditor } from "./useTaskEditor";
import { View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

import { Text } from "../../i18n";
import type { AppThemeColors } from "../../theme";
import { TASK_PRIORITY_OPTIONS, TASK_STATUS_FILTER_OPTIONS, TASK_STATUS_OPTIONS } from "../../ui/constants";
import { localTodayDate, splitList } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import type { Option } from "../../ui/types";
import { AdvancedOptions, EditorModal } from "../../ui/editorWidgets";
import { ModalField, ParticipantField } from "../../ui/editorFieldWidgets";
import { DropdownField } from "../../ui/selectionFieldWidgets";
import type {
  PartInstance,
  ReadinessStatus,
  PartDefinition,
  ManufacturingProcess,
  Material,
  Subsystem,
  TaskPriority,
  TaskStatus,
} from "../../types/domain";
import { TaskDependenciesField } from "./TaskDependenciesField";
import { selectScheduleLink } from "./taskDraft";
import { TaskManufacturingFields } from "./TaskManufacturingFields";

type TaskEditorModalProps = {
  editor: ReturnType<typeof useTaskEditor>;
  appResponsiveStyles: { calloutBody: StyleProp<TextStyle>; calloutBox: StyleProp<ViewStyle>; calloutTitle: StyleProp<TextStyle> };
  projectOptions: Option[];
  workTypeOptions: Option[];
  workTypesById: Record<string, import("../../types/domain").WorkType | undefined>;
  workstreamOptions: Option[];
  scheduleOptions: Option[];
  scheduleNamesByRef: Record<string, string | undefined>;
  manufacturingProcesses: ManufacturingProcess[];
  materials: Material[];
  isLandscapeCardLayout: boolean;
  ownerOptions: Option[];
  mentorOptions: Option[];
  partInstances: PartInstance[];
  partDefinitionsById: Record<string, PartDefinition | undefined>;
  subsystemsById: Record<string, Subsystem | undefined>;
  themeColors: AppThemeColors;
};

export function TaskEditorModal({
  editor,
  appResponsiveStyles,
  projectOptions,
  workTypeOptions,
  workTypesById,
  workstreamOptions,
  scheduleOptions,
  scheduleNamesByRef,
  manufacturingProcesses,
  materials,
  isLandscapeCardLayout,
  ownerOptions,
  mentorOptions,
  partInstances,
  partDefinitionsById,
  subsystemsById,
  themeColors,
}: TaskEditorModalProps) {
  const [partDependencyId, setPartDependencyId] = useState("");
  const { selectSubsystem, selectMechanism, selectPart, addTaskDependency, availableTaskDependencyOptions, deleteTaskDraft, downstreamTaskDependencies, missingTaskDependencyIds, removeTaskDependency, selectedTaskDependencies, setTaskDependencySearch, setTaskDraft, taskDependencyReadinessMessage, taskDependencySearch, taskDraft, taskEditorError, taskEditorMode, closeTaskEditor: onCancel, saveTaskDraft: onSave } = editor;

  const { mechanismOptions, mechanism, partOptions, part } = editor.targets;
  const statusOptions = taskEditorMode === "create"
    ? TASK_STATUS_OPTIONS.filter(option => option.id !== "complete")
    : taskDraft.status === "unrecorded" ? TASK_STATUS_FILTER_OPTIONS : TASK_STATUS_OPTIONS;
  const partChoices = partOptions.map(({ id, partDefinitionId }) => {
    const definition = partDefinitionsById[partDefinitionId];
    return { id, name: `${definition?.name ?? "Part"} ${definition?.revision ?? ""}` };
  });

  return (
    <EditorModal
      onCancel={onCancel}
      onDelete={taskEditorMode === "edit" ? deleteTaskDraft : undefined}
      onSave={onSave}
      saveLabel={taskEditorMode === "edit" ? "Update task" : "Create task"}
      title={taskEditorMode === "edit" ? "Edit task" : "Create task"}
      visible={Boolean(taskEditorMode)}
    >
      {taskEditorError ? (
        <Callout
          body={taskEditorError}
          title="Task could not be saved"
          responsiveStyles={appResponsiveStyles}
        />
      ) : null}
      {taskDependencyReadinessMessage ? (
        <Callout
          body={taskDependencyReadinessMessage}
          title="Waiting on dependencies"
          responsiveStyles={appResponsiveStyles}
        />
      ) : null}
      <View style={isLandscapeCardLayout ? styles.taskEditorLandscapeGrid : styles.taskEditorStack}>
        <View style={[styles.taskEditorStack, isLandscapeCardLayout && styles.taskEditorLandscapeColumn]}>
          <ModalField
            label="Title"
            onChangeText={(value) => setTaskDraft((current) => ({ ...current, title: value }))}
            placeholder="Task title"
            value={taskDraft.title}
          />
          <ModalField
            label="Summary"
            multiline
            onChangeText={(value) => setTaskDraft((current) => ({ ...current, summary: value }))}
            placeholder="Task summary"
            value={taskDraft.summary}
          />
          <ModalField
            label="Start date (YYYY-MM-DD)"
            onChangeText={(value) => setTaskDraft((current) => ({ ...current, startDate: value }))}
            placeholder={localTodayDate()}
            value={taskDraft.startDate}
          />
          <ModalField
            label="End date required (YYYY-MM-DD)"
            onChangeText={(value) => setTaskDraft((current) => ({ ...current, dueDate: value }))}
            placeholder="2026-04-24"
            value={taskDraft.dueDate}
          />
          <DropdownField
            clearLabel="No subsystem"
            label="Subsystem"
            onChange={selectSubsystem}
            options={editor.subsystemOptions}
            placeholder="Select subsystem"
            value={taskDraft.subsystemIds[0] ?? ""}
          />
          <DropdownField label="Project" onChange={editor.selectProject} options={projectOptions} value={taskDraft.projectId} />
          <DropdownField
            label="Work type"
            onChange={(value) =>
              setTaskDraft(current => ({
                ...current, workTypeId: value,
                manufacturingDetails: workTypesById[value]?.code === "manufacturing" ? current.manufacturingDetails : null,
              }))
            }
            options={workTypeOptions}
            placeholder="Select work type"
            value={taskDraft.workTypeId}
          />
          <DropdownField
            clearLabel="Unassigned group"
            label="Responsible group"
            onChange={(value) => setTaskDraft((current) => ({ ...current, responsibleGroupId: value }))}
            options={editor.responsibleGroupOptions}
            value={taskDraft.responsibleGroupId}
          />
          <ParticipantField
            label="Workstreams"
            onChange={(value) => setTaskDraft((current) => ({ ...current, workstreamIds: splitList(value) }))}
            options={workstreamOptions}
            value={taskDraft.workstreamIds.join(",")}
          />
        </View>

        <View style={[styles.taskEditorStack, isLandscapeCardLayout && styles.taskEditorLandscapeColumn]}>
          <DropdownField
            clearLabel="No mechanism"
            label="Mechanism"
            onChange={selectMechanism}
            options={mechanismOptions}
            placeholder="Select mechanism"
            value={mechanism?.id ?? ""}
          />
          <DropdownField
            clearLabel="No part instance"
            label="Part instance"
            onChange={selectPart}
            options={partChoices}
            placeholder="Select part instance"
            value={part?.id ?? ""}
          />
          <DropdownField
            clearLabel="No schedule link"
            label="Schedule link"
            onChange={value => setTaskDraft(current => selectScheduleLink(current, value))}
            options={scheduleOptions}
            placeholder="Select schedule record"
            value={taskDraft.scheduleRefs[0] ? `${taskDraft.scheduleRefs[0].kind}:${taskDraft.scheduleRefs[0].id}` : ""}
          />
          <DropdownField
            clearLabel="No owner"
            label="Owner"
            onChange={(value) => setTaskDraft((current) => ({ ...current, ownerId: value }))}
            options={ownerOptions}
            placeholder="Select owner"
            value={taskDraft.ownerId}
          />
          <DropdownField
            clearLabel="No mentor"
            label="Mentor"
            onChange={(value) => setTaskDraft((current) => ({ ...current, mentorId: value }))}
            options={mentorOptions}
            placeholder="Select mentor"
            value={taskDraft.mentorId}
          />
          <DropdownField
            label="Status"
            onChange={(value) =>
              setTaskDraft((current) => ({ ...current, status: value as TaskStatus }))
            }
            options={statusOptions}
            value={taskDraft.status}
          />
          <DropdownField
            label="Priority"
            onChange={(value) =>
              setTaskDraft((current) => ({ ...current, priority: value as TaskPriority }))
            }
            options={TASK_PRIORITY_OPTIONS}
            value={taskDraft.priority}
          />
          <AdvancedOptions>
            <View style={styles.modalField}>
              <Text style={[styles.modalFieldLabel, { color: themeColors.subtleText }]}>
                Traceability
              </Text>
              <Text
                style={[
                  styles.modalFieldInput,
                  {
                    backgroundColor: themeColors.canvas,
                    borderColor: themeColors.border,
                    color: themeColors.ink,
                  },
                ]}
              >
                {`${subsystemsById[taskDraft.subsystemIds[0]]?.name ?? "No subsystem"} / `}
                {`${workTypesById[taskDraft.workTypeId]?.name ?? "No work type"} / `}
                {`${mechanism?.name ?? "No mechanism"} / `}
                {`${part ? partDefinitionsById[part.partDefinitionId]?.name ?? "Part" : "No part instance"} / `}
                {`${taskDraft.scheduleRefs[0] ? scheduleNamesByRef[`${taskDraft.scheduleRefs[0].kind}:${taskDraft.scheduleRefs[0].id}`] : "No schedule link"}`}
              </Text>
            </View>
            <ModalField
              label="Estimated hours"
              keyboardType="decimal-pad"
              onChangeText={(value) =>
                setTaskDraft((current) => ({ ...current, estimatedHours: value }))
              }
              placeholder="4"
              value={taskDraft.estimatedHours}
            />

            <ModalField
              label="Checklist / substeps (comma separated)"
              multiline
              onChangeText={(value) =>
                setTaskDraft((current) => ({ ...current, checklistItemsText: value }))
              }
              placeholder="Cut bracket, Deburr, Test fit, Add photo evidence"
              value={taskDraft.checklistItemsText}
            />
            <TaskDependenciesField
              addTaskDependency={addTaskDependency}
              availableTaskDependencyOptions={availableTaskDependencyOptions}
              downstreamTaskDependencies={downstreamTaskDependencies}
              missingTaskDependencyIds={missingTaskDependencyIds}
              removeTaskDependency={removeTaskDependency}
              selectedTaskDependencies={selectedTaskDependencies}
              setTaskDependencySearch={setTaskDependencySearch}
              subsystemsById={subsystemsById}
              taskDependencySearch={taskDependencySearch}
              themeColors={themeColors}
            />
            <DropdownField label="Milestone dependency" value="" placeholder="Select milestone"
              options={scheduleOptions.filter(option => option.id.startsWith("milestone:"))}
              onChange={value => editor.addDependency({
                kind: "milestone", refId: value.slice("milestone:".length), dependencyType: "hard", requiredState: "ready",
              })} />
            <DropdownField label="Part instance dependency" value={partDependencyId} onChange={setPartDependencyId}
              options={partInstances.map(part => ({ id: part.id, name: `${partDefinitionsById[part.partDefinitionId]?.partNumber ?? part.id} · ${part.location.kind}` }))} />
            {partDependencyId ? <>
              <DropdownField label="Required physical location" value="" placeholder="Select location state"
                options={["stock", "installed", "repair", "retired", "lost", "unlocated"].map(id => ({ id, name: id }))}
                onChange={value => editor.addDependency({
                  kind: "part-instance", refId: partDependencyId, dependencyType: "hard",
                  requiredCondition: { kind: "physical-location", value: value as PartInstance["location"]["kind"] },
                })} />
              <DropdownField label="Required derived readiness" value="" placeholder="Select readiness state"
                options={["not-ready", "blocked", "qa", "ready"].map(id => ({ id, name: id }))}
                onChange={value => editor.addDependency({
                  kind: "part-instance", refId: partDependencyId, dependencyType: "hard",
                  requiredCondition: { kind: "derived-readiness", value: value as ReadinessStatus },
                })} />
            </> : null}
            {taskDraft.dependencies.filter(edge => edge.kind !== "task").map((edge, index) => (
              <Text key={`${edge.kind}:${edge.refId}:${index}`} accessibilityRole="button"
                onPress={() => editor.removeDependency(edge)} style={styles.queueMetaLine}>
                {edge.kind}: {edge.refId} · {edge.kind === "part-instance"
                  ? `${edge.requiredCondition.kind}: ${edge.requiredCondition.value}` : edge.requiredState} · Remove
              </Text>
            ))}
            {workTypesById[taskDraft.workTypeId]?.code === "manufacturing" ? (
              <TaskManufacturingFields details={taskDraft.manufacturingDetails} processes={manufacturingProcesses}
                materials={materials} onChange={manufacturingDetails => setTaskDraft(current => ({ ...current, manufacturingDetails }))} />
            ) : null}
          </AdvancedOptions>
        </View>
      </View>
    </EditorModal>
  );
}
