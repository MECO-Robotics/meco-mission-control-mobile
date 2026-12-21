import { useMemo } from "react";
import { homeOverview } from "./homeOverview";
import { ActionButton } from "../../ui/ActionButton";
import { Pressable, View } from "react-native";

import { Text } from "../../i18n";
import { capitalize, localTodayDate } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import {
  EmptyState,
  StatusPill,
  SummaryRow,
  WorkspacePanel,
} from "../../ui/ui";

import type { AppScreenProps } from "../types";
import { AttendanceStatusMark } from "./AttendanceStatusMark";

export function HomeScreen(props: AppScreenProps) {
  const {
    appResponsiveStyles,
    attendancePreview,
    membersById, subsystemsById, taskById, taskDependencies,
    isSyncing,
    openEditTaskEditor,
    openEditPurchaseEditor,
    purchaseItems,
    setActiveTab,
    syncFromBackend,
    tasks,
  } = props;

  const today = localTodayDate();
  const { actions, summary } = useMemo(() => homeOverview({
    tasks, purchaseItems, taskById, membersById, subsystemsById, taskDependencies,
  }, today), [tasks, purchaseItems, taskById, membersById, subsystemsById, taskDependencies, today]);

  const openAction = (item: typeof actions[number]) => {
    if (item.source === "task") openEditTaskEditor(item.record);
    else if (item.record.sourceReference) setActiveTab("resources-purchases");
    else openEditPurchaseEditor(item.record);
  };

  return (
    <WorkspacePanel
      title="Home"
      subtitle="Priority tasks and workspace status for the next execution window."
      actions={
        <ActionButton
          onPress={() => syncFromBackend()}
          variant="primary"
          responsiveStyles={appResponsiveStyles}
        >
          {isSyncing ? "Refreshing" : "Refresh"}
        </ActionButton>
      }
    >
      <View style={styles.homeSection}>
        <Pressable
          accessibilityRole="button"
          onPress={() => setActiveTab("work-tasks")}
          style={styles.homeSectionHeader}
        >
          <Text style={[styles.subsectionLabel, appResponsiveStyles.subsectionLabel]}>
            Needs attention
          </Text>
          <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
            The highest-risk work and unresolved risks across projects.
          </Text>
        </Pressable>
        {actions.map((item) => (
          <Pressable
            accessibilityRole="button"
            key={`${item.source}-${item.record.id}`}
            onPress={() => openAction(item)}
            style={[styles.queueRowCard, appResponsiveStyles.rowCard]}
          >
            <View style={styles.queueRowHeader}>
              <View style={styles.queueRowPrimaryText}>
                <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>
                  {item.record.title}
                </Text>
                <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                  {item.detail}
                </Text>
              </View>
              <StatusPill label={item.label} value={item.priority} />
            </View>
          </Pressable>
        ))}
        {actions.length === 0 ? (
          <EmptyState text="No urgent work is visible right now." />
        ) : null}
      </View>

      <SummaryRow chips={summary} />
      <View style={styles.quickActionRow}>
        {([
          ["work-tasks", "Open Kanban"], ["work-schedule", "View schedule"],
          ["work-activity", "Activity"], ["resources-purchases", "Purchasing"],
        ] as const).map(([destination, label]) => <Pressable key={destination} accessibilityRole="button"
          onPress={() => setActiveTab(destination)} style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, { minHeight: 44 }]}>
          <Text style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>{label}</Text>
        </Pressable>)}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => setActiveTab("team-people")}
        style={styles.homeSection}
      >
        <View style={styles.homeSectionHeader}>
          <Text style={[styles.subsectionLabel, appResponsiveStyles.subsectionLabel]}>
            Session attendance
          </Text>
          <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
            {attendancePreview.length} people in this local session preview — tap for everyone.
          </Text>
        </View>
        {attendancePreview.map(({ member, status }) => (
          <View
            key={member.id}
            style={[styles.attendanceRow, appResponsiveStyles.rowCard]}
          >
            <View style={styles.queueRowPrimaryText}>
              <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>
                {member.name}
              </Text>
              <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                {capitalize(member.role)}
              </Text>
            </View>
            <AttendanceStatusMark status={status} />
          </View>
        ))}
        {attendancePreview.length === 0 ? (
          <EmptyState text="No one is marked as coming yet." />
        ) : null}
      </Pressable>
    </WorkspacePanel>
  );
}
