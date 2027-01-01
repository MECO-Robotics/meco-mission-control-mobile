import { ActionButton } from "../../ui/ActionButton";
import { Pressable, View } from "react-native";

import { Text } from "../../i18n";
import {
  EVENT_TYPE_STYLES,
  SUBVIEW_INTERACTION_GUIDANCE,
} from "../../ui/constants";
import { formatDateTime, localTodayDate, scheduleDay } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import {
  EmptyState,
  FilterToolbar,
  InteractionNote,
  OptionChipRow,
  SearchField,
  SummaryRow,
  WorkspacePanel,
} from "../../ui/ui";
import type { MilestoneSortField } from "../../ui/types";

import type { TaskScreenProps } from "./taskScreenTypes";

type ScheduleAgendaScreenProps = Pick<TaskScreenProps,
  | "appResponsiveStyles" | "events" | "isCompactLayout"
  | "milestoneSearch" | "milestoneSortField" | "milestoneSortOrder"
  | "milestoneTypeFilter" | "openCreateMilestoneEditor"
  | "openEditMilestoneEditor" | "setMilestoneSearch" | "setMilestoneSortField"
  | "setMilestoneSortOrder" | "setMilestoneTypeFilter" | "projects" | "tasks" | "membersById" | "openEditTaskEditor"
>;

export function ScheduleAgendaScreen(props: ScheduleAgendaScreenProps) {
  const {
    appResponsiveStyles,
    events,
    isCompactLayout,
    milestoneSearch,
    milestoneSortField,
    milestoneSortOrder,
    milestoneTypeFilter,
    openCreateMilestoneEditor,
    openEditMilestoneEditor,
    setMilestoneSearch,
    setMilestoneSortField,
    setMilestoneSortOrder,
    setMilestoneTypeFilter,
    projects,
    tasks,
    membersById,
  } = props;

  const today = localTodayDate();
  const query = milestoneSearch.trim().toLowerCase();
  const names = new Map(projects.map(project => [project.id, project.name]));
  const upcoming = [
    ...events.map(entry => ({
      kind: "schedule" as const, entry, day: scheduleDay(entry.startDateTime),
      time: entry.startDateTime.includes("T") ? Date.parse(entry.startDateTime) : 0,
      title: entry.title, type: entry.type, project: entry.projectIds.map(id => names.get(id) ?? "Unknown project").join(", "),
    })),
    ...tasks.filter(task => task.dueDate).map(task => ({
      kind: "task-deadline" as const, task, time: 0, day: task.dueDate!.slice(0, 10), title: task.title,
      type: "task-deadline", project: names.get(task.projectId) ?? "Unknown project",
    })),
  ].filter(item => !item.day || item.day >= today);
  const milestoneTypeOptions = [...new Set(upcoming.map(item => item.type))].map(type => ({ id: type, name: type.replaceAll("-", " ") }));
  const agendaItems = upcoming.filter(item => {
    if (milestoneTypeFilter !== "all" && item.type !== milestoneTypeFilter) return false;
    if (!query) return true;
    const context = item.kind === "schedule" ? [item.entry.description, item.entry.location]
      : [item.task.summary, membersById[item.task.ownerId ?? ""]?.name];
    return [item.title, item.project, ...context].join(" ").toLowerCase().includes(query);
  }).sort((left, right) => {
    const byField = milestoneSortField === "startDateTime" ? 0 : left[milestoneSortField].localeCompare(right[milestoneSortField]);
    const byDate = (left.day || "9999").localeCompare(right.day || "9999");
    return (byField || byDate || left.time - right.time || 0) * (milestoneSortOrder === "asc" ? 1 : -1);
  });

  const getMilestoneSortIcon = (field: MilestoneSortField) => {
    if (milestoneSortField !== field) {
      return "";
    }

    return milestoneSortOrder === "asc" ? " ^" : " v";
  };

  const toggleMilestoneSort = (field: MilestoneSortField) => {
    if (milestoneSortField === field) {
      setMilestoneSortOrder((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }

    setMilestoneSortField(field);
    setMilestoneSortOrder("asc");
  };

  return (
    <WorkspacePanel
      title="Schedule agenda"
      subtitle="Search upcoming work by location, project or task owner."
      actions={
        <ActionButton
          onPress={openCreateMilestoneEditor}
          variant="primary"
          responsiveStyles={appResponsiveStyles}
        >
          Add
        </ActionButton>
      }
    >
      <FilterToolbar>
        <SearchField
          onChangeText={setMilestoneSearch}
          placeholder="Search schedule"
          value={milestoneSearch}
        />

        <OptionChipRow
          allLabel="All types"
          onChange={setMilestoneTypeFilter}
          options={milestoneTypeOptions}
          value={milestoneTypeFilter}
        />

      </FilterToolbar>

      {!isCompactLayout && <SummaryRow chips={[
        { label: "Upcoming", value: String(agendaItems.length) },
        { label: "Task deadlines", value: String(agendaItems.filter(item => item.kind === "task-deadline").length) },
      ]} />}

      {!isCompactLayout ? (
        <View style={styles.tableHeaderRow}>
          <Pressable
            onPress={() => toggleMilestoneSort("title")}
            style={styles.tableHeaderButtonPrimary}
          >
            <Text
              style={[
                styles.tableHeaderText,
                styles.tableHeaderPrimary,
                appResponsiveStyles.tableHeaderText,
              ]}
            >
              Schedule item{getMilestoneSortIcon("title")}
            </Text>
          </Pressable>
          <Pressable onPress={() => toggleMilestoneSort("type")} style={styles.tableHeaderButton}>
            <Text style={[styles.tableHeaderText, appResponsiveStyles.tableHeaderText]}>Type{getMilestoneSortIcon("type")}</Text>
          </Pressable>
          <Pressable
            onPress={() => toggleMilestoneSort("startDateTime")}
            style={styles.tableHeaderButton}
          >
            <Text style={[styles.tableHeaderText, appResponsiveStyles.tableHeaderText]}>
              Start{getMilestoneSortIcon("startDateTime")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {agendaItems.map((item) => item.kind === "schedule" ? (() => {
        const entry = item.entry;
        const eventStyle = EVENT_TYPE_STYLES[entry.type] ?? EVENT_TYPE_STYLES["internal-review"];
        const content = <View style={[styles.queueRowCard, { backgroundColor: eventStyle.rowBackground, borderColor: eventStyle.borderColor }, appResponsiveStyles.rowCard]}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{entry.title}</Text>
          <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>{entry.recordType} · {entry.type} · {entry.startDateTime ? formatDateTime(entry.startDateTime) : entry.dateLabel || "Date unknown"}{entry.endAt ? ` – ${formatDateTime(entry.endAt)}` : ""}</Text>
          <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>{[item.project, entry.location].filter(Boolean).join(" · ") || "All projects"}</Text>
          {!!entry.description && <Text selectable>{entry.description}</Text>}
        </View>;
        return entry.recordType === "milestone"
          ? <Pressable key={`${entry.recordType}:${entry.id}`} onPress={() => openEditMilestoneEditor(entry)}>{content}</Pressable>
          : <View key={`${entry.recordType}:${entry.id}`}>{content}</View>;
      })() : (() => {
        const task = item.task;
        const ownerName = membersById[task.ownerId ?? ""]?.name ?? "Unassigned";
        return <Pressable key={`task-deadline:${task.id}`} onPress={() => props.openEditTaskEditor(task)} style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{task.title}</Text>
          <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Task deadline · {task.dueDate} · {item.project} · {ownerName} · {task.status}{task.isWaitingOnDependency ? " · readiness: waiting on dependency" : task.isBlocked ? " · readiness: blocked" : ""}</Text>
        </Pressable>;
      })())}

      {agendaItems.length === 0 ? <EmptyState text="No upcoming meetings, events, milestones, or Task deadlines match these filters." /> : null}

      <InteractionNote steps={SUBVIEW_INTERACTION_GUIDANCE.milestones} />
    </WorkspacePanel>
  );
}
