import { WorkPhotoLink } from "./WorkPhotoLink";
import { ActionButton } from "../../ui/ActionButton";
import { WorkLogTimerDisplay } from "./WorkLogTimerDisplay";
import { Modal, Pressable, useWindowDimensions, View } from "react-native";
import { useState } from "react";

import { Text } from "../../i18n";
import { isRecordedWorkLog } from "../../services/workLogDraftSync";
import {
  SUBVIEW_INTERACTION_GUIDANCE,
  WORKLOG_SORT_OPTIONS,
} from "../../ui/constants";
import { formatDate, formatLoggedTime } from "../../ui/helpers";
import { getResponsiveMetrics } from "../../ui/responsive";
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
import type { WorkLogSortMode } from "../../ui/types";

import type { AppScreenProps } from "../types";

const syncLabels = { failed: "SYNC FAILED", syncing: "SYNCING", pending: "PENDING" };

export function WorkLogsScreen(props: AppScreenProps) {
  const {
    appResponsiveStyles,
    canMentorApprove,
    editTagStyle,
    workLogBrowse: { rows, failedRows, summary, filters, updateFilters },
    isSyncing,
    syncFromBackend,
    membersById,
    openCreateWorkLogEditor,
    openWorkLogFromTimer,
    openEditWorkLogEditor,
    pauseWorkLogTimer,
    resumeWorkLogTimer,
    discardPausedWorkLogTimer,
    startWorkLogTimer,
    subsystems,
    subsystemsById,
    taskById,
    themeColors,
    workLogTimer,
  } = props;
  const { width } = useWindowDimensions();
  const { isCompact } = getResponsiveMetrics(width);
  const [showFailures, setShowFailures] = useState(false);
  const visibleRows = showFailures ? failedRows : rows;
  const [discardTimerId, setDiscardTimerId] = useState<string | null>(null);
  const [isAddMenuVisible, setIsAddMenuVisible] = useState(false);
  const [isFiltersVisible, setIsFiltersVisible] = useState(false);

  const openAddWorkLog = () => {
    setIsAddMenuVisible(false);
    openCreateWorkLogEditor();
  };

  const startTimer = () => {
    setIsAddMenuVisible(false);
    startWorkLogTimer();
  };

  return (
    <WorkspacePanel
      title="Work logs"
      keepSubtitleVisible={showFailures}
      subtitle={showFailures ? "Retry sync includes failed photos from all work logs." : "Search by task or notes, then verify hours, participants, and linked subsystem impact."}
      actions={showFailures ? (
        <View style={styles.taskQueueHeaderActions}>
          <ActionButton accessibilityRole="button" onPress={() => setShowFailures(false)} variant="quick" responsiveStyles={appResponsiveStyles}>
            Back to logs
          </ActionButton>
          <ActionButton accessibilityRole="button" disabled={isSyncing} onPress={() => syncFromBackend("retry-drafts")} variant="primary" responsiveStyles={appResponsiveStyles}>
            {isSyncing ? "Syncing…" : "Retry sync"}
          </ActionButton>
        </View>
      ) : (
        <View style={styles.taskQueueHeaderActions}>
          <ActionButton
            onPress={() => setIsFiltersVisible(true)}
            variant="primary"
            responsiveStyles={appResponsiveStyles}
          >
            Filters
          </ActionButton>
          <ActionButton
            onPress={() => setIsAddMenuVisible(true)}
            variant="primary"
            responsiveStyles={appResponsiveStyles}
          >
            Add
          </ActionButton>
        </View>
      )}
    >
      {!showFailures && workLogTimer ? (
        <View style={[styles.workTimerCard, appResponsiveStyles.rowCard]}>
          <View style={styles.queueRowHeader}>
            <View style={styles.queueRowPrimaryText}>
              <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{workLogTimer.taskId ? taskById[workLogTimer.taskId]?.title ?? "Missing task" : "Work timer"}</Text>
              <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                <WorkLogTimerDisplay timer={workLogTimer} />
              </Text>
            </View>
            <Text style={editTagStyle}>{workLogTimer.isPaused ? "PAUSED" : "RUNNING"}</Text>
          </View>
          <View style={styles.quickActionRow}>
            {discardTimerId !== workLogTimer.id &&
              <ActionButton accessibilityRole="button" onPress={openWorkLogFromTimer} variant="quick" responsiveStyles={appResponsiveStyles}>
                {workLogTimer.isPaused ? "Log Time" : "Stop & review"}
              </ActionButton>}
            {workLogTimer.isPaused ? (
              discardTimerId === workLogTimer.id ? <View>
                <Text accessibilityLiveRegion="polite" style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                  Discard this elapsed time without creating a work log?
                </Text>
                <View style={styles.quickActionRow}>
                  <ActionButton accessibilityRole="button" onPress={() => setDiscardTimerId(null)} variant="quick" responsiveStyles={appResponsiveStyles}>Keep timer</ActionButton>
                  <ActionButton accessibilityRole="button" onPress={() => {
                    discardPausedWorkLogTimer(discardTimerId);
                    setDiscardTimerId(null);
                  }} variant="quick" responsiveStyles={appResponsiveStyles}>Confirm discard</ActionButton>
                </View>
              </View> : <>
                <ActionButton accessibilityRole="button" onPress={() => resumeWorkLogTimer(workLogTimer.id)} variant="quick" responsiveStyles={appResponsiveStyles}>Resume</ActionButton>
                <ActionButton accessibilityRole="button" onPress={() => setDiscardTimerId(workLogTimer.id)} variant="quick" responsiveStyles={appResponsiveStyles}>Discard timer</ActionButton>
              </>
            ) : (
              <Pressable accessibilityRole="button" onPress={pauseWorkLogTimer} style={styles.quickActionButton}>
                <Text style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>
                  Pause
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : null}

      {!showFailures && failedRows.length > 0 ? (
        <ActionButton accessibilityRole="button" onPress={() => setShowFailures(true)} variant="quick" responsiveStyles={appResponsiveStyles}>
          {`Review failed drafts (${failedRows.length})`}
        </ActionButton>
      ) : null}
      {!showFailures && <SummaryRow chips={summary} />}

      {visibleRows.map((workLog) => {
        const task = taskById[workLog.taskId];
        const subsystemName = task ? (subsystemsById[(task.subsystemIds[0] ?? "")]?.name ?? "Unknown") : "Unknown";
        const date = workLog.date ? formatDate(workLog.date) : "Date not recorded";
        const time = workLog.recordType === "reconstructed" ? "Reconstructed coverage, no time recorded"
          : workLog.hours === null ? "Time not recorded" : `${formatLoggedTime(workLog.hours)} logged`;
        const editLabel = workLog.syncStatus ? syncLabels[workLog.syncStatus] : "OPEN";
        const canEditWorkLog = isRecordedWorkLog(workLog) && (workLog.syncStatus
          ? workLog.syncStatus !== "syncing"
          : canMentorApprove);
        const people = workLog.participantIds
          .map((participantId) => membersById[participantId]?.name)
          .filter((name): name is string => Boolean(name));

        return (
          <Pressable
            key={workLog.id}
            onPress={() => {
              if (canEditWorkLog) {
                openEditWorkLogEditor(workLog);
              }
            }}
            style={[styles.queueRowCard, appResponsiveStyles.rowCard]}
          >
            <View style={styles.queueRowHeader}>
              <View style={styles.queueRowPrimaryText}>
                <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{isCompact ? task?.title ?? "Missing task" : date}</Text>
                <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>{isCompact ? date + " · " + time : time}</Text>
              </View>
              <Text style={editTagStyle}>
                {canEditWorkLog ? editLabel : "VIEW"}
              </Text>
            </View>

            {isCompact ? (
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                {subsystemName} · {people.join(", ") || "Unassigned"}
              </Text>
            ) : <>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Task: {task?.title ?? "Missing task"}</Text>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Subsystem: {subsystemName}</Text>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>People: {people.join(", ") || "Unassigned"}</Text>
            </>}
            {workLog.recordType === "reconstructed" ? <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Not evidence of work. Date basis: {workLog.dateBasis ?? "unknown"}.</Text> : null}
            {workLog.recordType === "source-evidence" ? <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Source evidence. Date basis: {workLog.dateBasis ?? "unknown"}.</Text> : null}
            {workLog.sourceReference ? <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Source: {workLog.sourceReference}</Text> : null}
            <WorkPhotoLink url={workLog.photoUrl} />
            {workLog.syncStatus === "failed" ? (
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                Sync issue: {workLog.syncError ?? "Retry sync to confirm this log."}
              </Text>
            ) : null}
            {(!isCompact || Boolean(workLog.notes)) && <Text style={[styles.queueRowBody, appResponsiveStyles.rowBody]}>{workLog.notes || "No notes recorded."}</Text>}
          </Pressable>
        );
      })}

      {visibleRows.length === 0 ? (
        <EmptyState text={showFailures
          ? isSyncing ? "Syncing drafts…" : "No failed drafts. Edited drafts sync on refresh."
          : "No work logs match the current filters."} />
      ) : null}

      {!showFailures && <InteractionNote steps={SUBVIEW_INTERACTION_GUIDANCE.worklogs} />}

      <Modal
        animationType="fade"
        onRequestClose={() => setIsFiltersVisible(false)}
        transparent
        visible={isFiltersVisible}
      >
        <Pressable style={styles.modalScrim} onPress={() => setIsFiltersVisible(false)}>
          <Pressable
            style={[
              styles.workLogAddMenu,
              { backgroundColor: themeColors.surface, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.ink }]}>Filters</Text>
            <FilterToolbar>
              <SearchField
                onChangeText={(search) => updateFilters({ search })}
                placeholder="Search work logs"
                value={filters.search}
              />

              <OptionChipRow
                allLabel="All subsystems"
                onChange={(subsystemId) => updateFilters({ subsystemId })}
                options={subsystems}
                value={filters.subsystemId}
              />

              <OptionChipRow
                allLabel="Sort"
                onChange={(value) => updateFilters({ sort: value as WorkLogSortMode | "all" })}
                options={WORKLOG_SORT_OPTIONS}
                value={filters.sort}
              />
            </FilterToolbar>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        animationType="fade"
        onRequestClose={() => setIsAddMenuVisible(false)}
        transparent
        visible={isAddMenuVisible}
      >
        <Pressable style={styles.modalScrim} onPress={() => setIsAddMenuVisible(false)}>
          <Pressable
            style={[
              styles.workLogAddMenu,
              { backgroundColor: themeColors.surface, borderColor: themeColors.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: themeColors.ink }]}>Start work log</Text>
            <View style={styles.quickActionRow}>
              <Pressable
                onPress={openAddWorkLog}
                style={[styles.quickActionButton, styles.quickActionButtonPrimary]}
              >
                <Text style={styles.quickActionButtonPrimaryLabel}>Add Work Log</Text>
              </Pressable>
              {!workLogTimer && <Pressable onPress={startTimer} style={styles.quickActionButton}>
                <Text style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>
                  Start Timer
                </Text>
              </Pressable>}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </WorkspacePanel>
  );
}
