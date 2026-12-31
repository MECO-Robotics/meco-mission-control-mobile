import { useMemo, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { Text } from "../../i18n";
import type { ScheduleEntry } from "../../app/appModel";
import { formatDateTime, localDay, localTodayDate, scheduleDay } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import { ActionButton } from "../../ui/ActionButton";
import { EmptyState, WorkspacePanel } from "../../ui/ui";
import { useAppTheme } from "../../ui/themeContext";
import type { TaskScreenProps } from "./taskScreenTypes";
import type { Task } from "../../types/domain";

type Props = Pick<TaskScreenProps,
  "appResponsiveStyles" | "events" | "openCreateMilestoneEditor" | "openEditMilestoneEditor" | "tasks" | "membersById" | "projects"
>;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ScheduleCalendarScreen({ appResponsiveStyles, events, tasks, membersById, projects, openCreateMilestoneEditor, openEditMilestoneEditor }: Props) {
  const { colors } = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const compactDays = width / fontScale < 560;
  const entriesByDate = useMemo(() => events.reduce<Record<string, ScheduleEntry[]>>((grouped, entry) => {
    const date = scheduleDay(entry.startDateTime);
    if (date) (grouped[date] ??= []).push(entry);
    return grouped;
  }, {}), [events]);
  const tasksByDate = useMemo(() => tasks.reduce<Record<string, Task[]>>((grouped, task) => {
    if (task.dueDate) (grouped[task.dueDate.slice(0, 10)] ??= []).push(task);
    return grouped;
  }, {}), [tasks]);
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = localTodayDate();
    const dates = [...Object.keys(entriesByDate), ...Object.keys(tasksByDate)].sort();
    return dates.find(date => date >= today) ?? dates.at(-1) ?? today;
  });
  const selectedMonth = selectedDate.slice(0, 7);
  const visibleMonth = useMemo(() => new Date(selectedMonth + "-01T12:00:00"), [selectedMonth]);
  const days = useMemo(() => {
    const firstDay = visibleMonth.getDay();
    const count = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
    return Array.from({ length: Math.ceil((firstDay + count) / 7) * 7 }, (_, index) => {
      const day = index - firstDay + 1;
      return day < 1 || day > count ? null : new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day);
    });
  }, [visibleMonth]);
  const selectedEntries = entriesByDate[selectedDate] ?? [];

  const changeMonth = (delta: number) => {
    const nextMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + delta, 1);
    setSelectedDate(localDay(nextMonth));
  };

  return (
    <WorkspacePanel title="Schedule calendar" subtitle="Choose a day for meeting details and deadlines." actions={
      <ActionButton onPress={openCreateMilestoneEditor} variant="primary" responsiveStyles={appResponsiveStyles}>Add milestone</ActionButton>
    }>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
        <ActionButton onPress={() => changeMonth(-1)} variant="quick" responsiveStyles={appResponsiveStyles}>Previous</ActionButton>
        <Text accessibilityRole="header" style={{ flex: 1, textAlign: "center", fontWeight: "700" }}>{visibleMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>
        <ActionButton onPress={() => changeMonth(1)} variant="quick" responsiveStyles={appResponsiveStyles}>Next</ActionButton>
      </View>
      <View style={{ flexDirection: "row" }}>
        {DAY_NAMES.map((day) => <Text key={day} numberOfLines={1} adjustsFontSizeToFit style={{ width: `${100 / 7}%`, textAlign: "center", fontWeight: "700", paddingVertical: 8 }}>{day}</Text>)}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {days.map((day, index) => {
          const key = day ? localDay(day) : `empty-${index}`;
          const items = day ? entriesByDate[key] ?? [] : [];
          const deadlines = day ? tasksByDate[key] ?? [] : [];
          const count = items.length + deadlines.length;
          return <Pressable key={key} accessibilityRole={day ? "button" : undefined}
            accessibilityLabel={day ? `${day.toLocaleDateString()}, ${count} schedule items` : undefined}
            accessibilityState={day ? { selected: selectedDate === key } : undefined}
            onPress={day ? () => setSelectedDate(key) : undefined}
            style={{ width: `${100 / 7}%`, minHeight: 58, paddingVertical: 4, paddingHorizontal: 2, borderWidth: 0.5, borderColor: colors.border, backgroundColor: selectedDate === key ? colors.navySurface : "transparent" }}>
            {day ? <>
              <Text style={{ fontWeight: selectedDate === key ? "700" : "400" }}>{day.getDate()}</Text>
              {compactDays ? (
                count > 0 && <Text numberOfLines={1} adjustsFontSizeToFit style={{
                  color: colors.navyInk, backgroundColor: colors.navySurface,
                  textAlign: "center", borderRadius: 8, fontSize: 12, fontWeight: "700",
                }}>{count}</Text>
              ) : <>
                {items.slice(0, 2).map((entry) => <Text key={`${entry.recordType}:${entry.id}`} numberOfLines={1} style={{ fontSize: 9 }}>{entry.title}</Text>)}
                {deadlines.slice(0, Math.max(0, 2 - items.length)).map((task) => <Text key={`task:${task.id}`} numberOfLines={1} style={{ fontSize: 9 }}>Due: {task.title}</Text>)}
                {count > 2 ? <Text style={{ fontSize: 9 }}>+{count - 2} more</Text> : null}
              </>}
            </> : null}
          </Pressable>;
        })}
      </View>
      <Text accessibilityRole="header" style={{ fontWeight: "700", marginTop: 16, marginBottom: 8 }}>{new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</Text>
      {selectedEntries.length || tasksByDate[selectedDate]?.length ? <>{selectedEntries.map((entry) => {
        const content = <View style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{entry.title}</Text>
          <Text selectable style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
            {entry.recordType} · {entry.type} · {formatDateTime(entry.startDateTime)}{entry.endAt ? " – " + formatDateTime(entry.endAt) : ""}
            {entry.location ? " · " + entry.location : ""}
          </Text>
          {!!entry.description && <Text selectable>{entry.description}</Text>}
        </View>;
        return entry.recordType === "milestone"
          ? <Pressable key={`${entry.recordType}:${entry.id}`} onPress={() => openEditMilestoneEditor(entry)}>{content}</Pressable>
          : <View key={`${entry.recordType}:${entry.id}`}>{content}</View>;
      })}{(tasksByDate[selectedDate] ?? []).map((task) => {
        const project = projects.find((item) => item.id === task.projectId)?.name ?? "Unknown project";
        const owner = membersById[task.ownerId ?? ""]?.name ?? "Unassigned";
        return <View key={`task:${task.id}`} style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{task.title}</Text>
          <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>Task deadline · {project} · {owner} · {task.status}{task.isWaitingOnDependency ? " · readiness: waiting on dependency" : task.isBlocked ? " · readiness: blocked" : ""}</Text>
        </View>;
      })}</> : <EmptyState text="No schedule items or task deadlines on this day." />}
    </WorkspacePanel>
  );
}
