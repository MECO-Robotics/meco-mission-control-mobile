import { useMemo } from "react";
import { homeOverview } from "./homeOverview";
import { ActionButton } from "../../ui/ActionButton";
import { SymbolView } from "expo-symbols";
import { Pressable, View } from "react-native";

import { Text } from "../../i18n";
import { localTodayDate } from "../../ui/helpers";
import { useAppTheme } from "../../ui/themeContext";
import { styles, symbolFrame } from "../../ui/styles";
import {
  EmptyState,
  StatusPill,
  SummaryRow,
  WorkspacePanel,
} from "../../ui/ui";

import type { AppScreenProps } from "../types";
import { AttendanceScreen } from "./AttendanceScreen";

export function HomeScreen(props: AppScreenProps) {
  const {
    appResponsiveStyles,
    membersById, subsystemsById, taskById, taskDependencies,
    isSyncing,
    openEditTaskEditor,
    openEditPurchaseEditor,
    purchaseItems,
    setActiveTab,
    syncFromBackend,
    tasks,
  } = props;

  const { colors } = useAppTheme();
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
          ["work-tasks", "Open Kanban", { ios: "rectangle.3.group", android: "view_kanban" }],
          ["work-schedule", "View schedule", { ios: "calendar", android: "calendar_month" }],
          ["work-activity", "Activity", { ios: "waveform.path.ecg", android: "monitoring" }],
          ["resources-purchases", "Purchasing", { ios: "cart", android: "shopping_cart" }],
        ] as const).map(([destination, label, icon]) => (
          <View key={destination} style={{ flexBasis: "45%", flexGrow: 1 }}>
            <ActionButton accessibilityLabel={label} variant="quick" responsiveStyles={appResponsiveStyles}
              onPress={() => setActiveTab(destination)} icon={<SymbolView style={symbolFrame} name={icon} size={19} tintColor={colors.navyInk} />}>
              {label}
            </ActionButton>
          </View>
        ))}
      </View>

      <AttendanceScreen {...props} />
    </WorkspacePanel>
  );
}
