import { Pressable, View } from "react-native";

import { Text } from "../../i18n";
import type { AppThemeColors } from "../../theme";
import { STATUS_LABELS } from "../../ui/constants";
import { formatDate } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import { SearchField } from "../../ui/selectionWidgets";
import type { Subsystem, Task } from "../../types/domain";

import type { TaskDependencyDraft } from "./taskDraft";

type TaskEdge = Extract<TaskDependencyDraft, { kind: "task" }>;

type TaskDependenciesFieldProps = {
  addTaskDependency: (dependencyId: string) => void;
  availableTaskDependencyOptions: Task[];
  downstreamTaskDependencies: Task[];
  removeDependency: (edge: TaskEdge) => void;
  selectedTaskDependencies: { edge: TaskEdge; task?: Task }[];
  setTaskDependencySearch: (value: string) => void;
  subsystemsById: Record<string, Subsystem | undefined>;
  taskDependencySearch: string;
  themeColors: AppThemeColors;
};

function DependencyChip({
  edge,
  onPress,
  subsystemsById,
  task,
  themeColors,
  variant,
}: {
  edge?: TaskEdge;
  onPress?: () => void;
  subsystemsById: Record<string, Subsystem | undefined>;
  task: Task | undefined;
  themeColors: AppThemeColors;
  variant: "selected" | "available" | "downstream";
}) {
  const Chip = onPress ? Pressable : View;
  const selected = variant === "selected";
  const title = task?.title ?? `Missing task ${edge?.refId}`;
  const requirement = edge && `${edge.dependencyType === "hard" ? "Required" : "Advisory"} · ${STATUS_LABELS[edge.requiredState]}`;
  const downstream = variant === "downstream";
  return (
    <Chip
      {...(onPress ? { onPress, accessibilityRole: "button" as const } : {})}
      accessibilityLabel={edge ? `Remove ${title}, ${requirement}` : undefined}
      style={[styles.quickActionButton, {
        alignItems: "flex-start",
        backgroundColor: selected || downstream ? (selected ? themeColors.navySurface : themeColors.canvas) : themeColors.surface,
        borderColor: selected ? themeColors.navySurface : themeColors.border,
        gap: 2,
        maxWidth: "100%",
      }]}
    >
      <Text numberOfLines={2} style={[styles.quickActionButtonLabel, { color: selected ? themeColors.navyInk : themeColors.ink }]}>
        {title}
      </Text>
      {task && (
        <Text numberOfLines={2} style={{ color: selected ? themeColors.navyInk : themeColors.subtleText, fontSize: 11, fontWeight: "700" }}>
          {`${STATUS_LABELS[task.status]} | due ${formatDate(task.dueDate)} | ${subsystemsById[task.subsystemIds[0] ?? ""]?.name ?? "No subsystem"}`}
        </Text>
      )}
      {requirement && (
        <Text style={{ color: themeColors.navyInk, fontSize: 11, fontWeight: "700" }}>
          {requirement} · Remove
        </Text>
      )}
    </Chip>
  );
}

export function TaskDependenciesField({
  addTaskDependency,
  availableTaskDependencyOptions,
  downstreamTaskDependencies,
  removeDependency,
  selectedTaskDependencies,
  setTaskDependencySearch,
  subsystemsById,
  taskDependencySearch,
  themeColors,
}: TaskDependenciesFieldProps) {
  return (
    <View style={styles.modalField}>
      <Text style={[styles.modalFieldLabel, { color: themeColors.subtleText }]}>
        Dependencies
      </Text>
      <View
        style={[
          styles.modalFieldInput,
          { backgroundColor: themeColors.canvas, borderColor: themeColors.border },
        ]}
      >
        {selectedTaskDependencies.length > 0 ? (
          <View style={styles.quickActionRow}>
            {selectedTaskDependencies.map(({ edge, task }, index) => (
              <DependencyChip
                key={`${edge.refId}:${edge.dependencyType}:${edge.requiredState}:${index}`}
                edge={edge}
                onPress={() => removeDependency(edge)}
                subsystemsById={subsystemsById}
                task={task}
                themeColors={themeColors}
                variant="selected"
              />
            ))}
          </View>
        ) : (
          <Text style={{ color: themeColors.subtleText }}>No dependencies selected</Text>
        )}
      </View>
      {downstreamTaskDependencies.length > 0 ? (
        <View
          style={[
            styles.modalFieldInput,
            { backgroundColor: themeColors.surface, borderColor: themeColors.border },
          ]}
        >
          <Text
            style={[
              styles.quickActionButtonLabel,
              { color: themeColors.ink, marginBottom: 6 },
            ]}
          >
            Waiting on this task
          </Text>
          <View style={styles.quickActionRow}>
            {downstreamTaskDependencies.map((dependentTask) => (
              <DependencyChip key={dependentTask.id} subsystemsById={subsystemsById} task={dependentTask} themeColors={themeColors} variant="downstream" />
            ))}
          </View>
        </View>
      ) : null}
      <SearchField
        onChangeText={setTaskDependencySearch}
        placeholder="Search dependency tasks"
        value={taskDependencySearch}
      />
      {availableTaskDependencyOptions.length > 0 ? (
        <View style={styles.quickActionRow}>
            {availableTaskDependencyOptions.map((dependency) => (
              <DependencyChip key={dependency.id} onPress={() => addTaskDependency(dependency.id)} subsystemsById={subsystemsById} task={dependency} themeColors={themeColors} variant="available" />
            ))}
        </View>
      ) : null}
    </View>
  );
}
