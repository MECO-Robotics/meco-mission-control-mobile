import { usePagination } from "../../ui/usePagination";
import { eligibleTaskMentors, eligibleTaskOwners } from "../../data/taskPeople";
import { Callout } from "../../ui/Callout";
import { ActionButton } from "../../ui/ActionButton";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { Text } from "../../i18n";
import { SUBVIEW_INTERACTION_GUIDANCE } from "../../ui/constants";
import { getDefaultHelpMentorId } from "../../data/helpRequests";
import { styles } from "../../ui/styles";
import {
  InteractionNote,
  SummaryRow,
  WorkspacePanel,
} from "../../ui/ui";
import { QaReviewDetail } from "../reports/QaReviewDetail";
import { getQaReviewTaskId } from "../../app/appModel";
import type { Task } from "../../types/domain";
import { sortQaReviews } from "../reports/qaReviewOrdering";

import type { TaskScreenProps } from "./taskScreenTypes";
import { TaskQueueCard } from "./TaskQueueCard";
import { NeedHelpModal } from "../help/NeedHelpModal";
import { TaskQueueFilterSheet } from "../taskQueue/TaskQueueFilterSheet";
import { TaskReassignModal } from "../taskQueue/TaskReassignModal";
import { useTaskReassignModal } from "../taskQueue/useTaskReassignModal";
import { getVisibleTaskQueueSections } from "./taskQueuePagination";

type TaskQueueScreenProps = Pick<TaskScreenProps,
  | "queue" | "activeResponsibleGroupId" | "activeResponsibleGroupLabel" | "appResponsiveStyles"
  | "assignmentFor" | "claimTask"
  | "workTypesById" | "editTagStyle" | "eventsById" | "workstreamsById"
  | "isCompactLayout" | "isLandscapeCardLayout"
  | "mechanismsById" | "milestonesById" | "members" | "membersById"
  | "openCreateTaskEditor" | "startTaskTimer" | "taskTimer" | "openWorkLogFromTimer" | "openCreateWorkLogEditor" | "openEditTaskEditor"
  | "partInstancesById" | "partDefinitionsById" | "requestHelp" | "requestTaskQa"
  | "reassignTask" | "releaseTask" | "projectsById"
  | "setActiveResponsibleGroupId"
  | "canSubmitQa" | "qaRequests" | "openCreateQaReportEditor" | "startTask"
  | "subsystems" | "subsystemsById" | "responsibleGroups"
  | "taskById" | "taskDependencies"
  | "risks" | "setActiveTab"
  | "themeColors" | "qaReports"
>;

export function TaskQueueScreen(props: TaskQueueScreenProps) {
  const {
    queue,
    activeResponsibleGroupId,
    responsibleGroups,
    activeResponsibleGroupLabel,
    appResponsiveStyles,
    assignmentFor,
    claimTask,
    workTypesById,
    workstreamsById,
    editTagStyle,
    eventsById,
    isCompactLayout,
    isLandscapeCardLayout,
    mechanismsById,
    milestonesById,
    members,
    membersById,
    openCreateTaskEditor,
    startTaskTimer,
    taskTimer,
    openWorkLogFromTimer,
    openCreateWorkLogEditor,
    openEditTaskEditor,
    partInstancesById,
    partDefinitionsById,
    requestHelp,
    requestTaskQa,
    reassignTask,
    releaseTask,
    projectsById,
    setActiveResponsibleGroupId,
    canSubmitQa,
    qaRequests,
    openCreateQaReportEditor,
    startTask,
    subsystems,
    subsystemsById,
    taskById,
    taskDependencies,
    risks,
    setActiveTab,
    themeColors,
    qaReports,
  } = props;
  const [selectedQaTaskId, setSelectedQaTaskId] = useState<string | null>(null);
  const [helpRequestTask, setHelpRequestTask] = useState<Task | null>(null);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const { taskCount, taskQueueSections, taskSummary, resetFilters } = queue;
  const sortedQaReviews = useMemo(() => sortQaReviews(qaReports, taskById, taskDependencies), [qaReports, taskById, taskDependencies]);
  const selectedQaReview = selectedQaTaskId
    ? sortedQaReviews.find((review) => getQaReviewTaskId(review) === selectedQaTaskId) ?? null
    : null;
  const page = usePagination(taskCount, [activeResponsibleGroupId, queue.filters], "tasks");
  const visibleSections = getVisibleTaskQueueSections(taskQueueSections, page);

  const taskReassignModal = useTaskReassignModal({ reassignTask });
  const rosterMentors = helpRequestTask ? eligibleTaskMentors(members, projectsById[helpRequestTask.projectId]?.seasonId) : [];
  const reassignTaskSeason = taskReassignModal.task ? projectsById[taskReassignModal.task.projectId]?.seasonId : undefined;
  const mentorOptions = rosterMentors.map((mentor) => ({ id: mentor.id, name: mentor.name }));
  const defaultHelpMentorId = getDefaultHelpMentorId(helpRequestTask, rosterMentors);
  const reassignOwnerOptions = eligibleTaskOwners(members, reassignTaskSeason).map((member) => ({
    id: member.id,
    name: member.name,
  }));

  const closeHelpRequest = () => {
    setHelpRequestTask(null);
  };

  const submitTaskHelpRequest = async ({
    mentorId,
    reason,
  }: {
    mentorId: string;
    reason: string;
  }) => {
    if (!helpRequestTask) {
      return false;
    }

    const didRequestHelp = await requestHelp({
      taskId: helpRequestTask.id,
      reason,
      mentorId,
      requestedById: null,
    });

    if (didRequestHelp) {
      closeHelpRequest();
    }

    return didRequestHelp;
  };

  const taskCardContext = {
    responsibleGroups,
    isCompactLayout,
    appResponsiveStyles,
    assignmentFor,
    canSubmitQa,
    claimTask,
    workTypesById,
    workstreamsById,
    editTagStyle,
    eventsById,
    isLandscapeCardLayout,
    mechanismsById,
    milestonesById,
    membersById,
    openCreateQaReportEditor,
    startTaskTimer,
    taskTimer,
    openWorkLogFromTimer,
    openCreateWorkLogEditor,
    openEditTaskEditor,
    partInstancesById,
    partDefinitionsById,
    qaRequests,
    qaReports,
    releaseTask,
    requestTaskQa,
    startTask,
    subsystemsById,
    taskById,
    taskDependencies,
    risks,
    setActiveTab,
    themeColors,
  };
  const taskCardActions = {
    onOpenHelpRequest: setHelpRequestTask,
    onOpenQaReview: (task: Task) => setSelectedQaTaskId(task.id),
    onOpenReassign: taskReassignModal.open,
  };

const renderScreen = () => {
  return (
    <WorkspacePanel
      title={`${activeResponsibleGroupLabel} Kanban`}
      subtitle="Search and filter executable work for the selected responsible group."
      actions={
        <View style={styles.taskQueueHeaderActions}>
          <Pressable
            onPress={() => setIsFiltersOpen(true)}
            style={[
              styles.primaryAction,
              appResponsiveStyles.primaryAction,
            ]}
          >
            <Text
              style={[
                styles.primaryActionLabel,
                appResponsiveStyles.primaryActionLabel,
              ]}
            >
              Filters
            </Text>
          </Pressable>
          <ActionButton
            onPress={openCreateTaskEditor}
            variant="primary"
            responsiveStyles={appResponsiveStyles}
          >
            Add
          </ActionButton>
        </View>
      }
    >
      <QaReviewDetail review={selectedQaReview}
        membersById={membersById} partDefinitionsById={partDefinitionsById} onClose={() => setSelectedQaTaskId(null)} />
      <SummaryRow chips={taskSummary} />

      {!isCompactLayout ? (
        <View style={styles.tableHeaderRow}>
          <Text
            style={[
              styles.tableHeaderText,
              styles.tableHeaderPrimary,
              appResponsiveStyles.tableHeaderText,
            ]}
          >
            Task
          </Text>
          <Text style={[styles.tableHeaderText, appResponsiveStyles.tableHeaderText]}>Owner</Text>
          <Text style={[styles.tableHeaderText, appResponsiveStyles.tableHeaderText]}>Due</Text>
          <Text style={[styles.tableHeaderText, appResponsiveStyles.tableHeaderText]}>Status</Text>
        </View>
      ) : null}

      {visibleSections.map((section) => (
        <View key={section.id}>
          {section.tasks.length > 0 && isCompactLayout ? (
            <Text accessibilityRole="header" style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>
              {section.title} · {section.totalTasks}
            </Text>
          ) : section.tasks.length > 0 ? (
            <Callout
              responsiveStyles={appResponsiveStyles}
              title={section.title}
              body={[section.totalTasks, " task", section.totalTasks === 1 ? "" : "s"]}
            />
          ) : section.totalTasks === 0 && section.emptyTitle ? (
            <Callout
              responsiveStyles={appResponsiveStyles}
              title={section.emptyTitle}
              body={section.emptyBody}
            />
          ) : null}

          {section.tasks.map((task) => (
            <TaskQueueCard
              key={task.id}
              task={task}
              indicators={queue.indicatorsFor(task)}
              context={taskCardContext}
              actions={taskCardActions}
            />
          ))}
        </View>
      ))}

      {taskCount === 0 ? (
        <View style={[styles.calloutBox, appResponsiveStyles.calloutBox]}>
          <Text style={[styles.calloutTitle, appResponsiveStyles.calloutTitle]}>
            No matching tasks
          </Text>
          <Text style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>
            Try clearing search, owner, status, priority, flag, subsystem, and archive filters.
          </Text>
          <View style={styles.quickActionRow}>
            <ActionButton
              onPress={resetFilters}
              variant="quick"
              responsiveStyles={appResponsiveStyles}
            >
              Reset filters
            </ActionButton>
            <ActionButton
              onPress={openCreateTaskEditor}
              variant="quick"
              responsiveStyles={appResponsiveStyles}
            >
              Add task
            </ActionButton>
          </View>
        </View>
      ) : null}

      {page.controls}
      <InteractionNote steps={SUBVIEW_INTERACTION_GUIDANCE.queue} />
      {helpRequestTask && <NeedHelpModal
        appResponsiveStyles={appResponsiveStyles}
        contextTitle={helpRequestTask.title}
        defaultMentorId={defaultHelpMentorId}
        mentorOptions={mentorOptions}
        onCancel={closeHelpRequest}
        onSubmit={submitTaskHelpRequest}
        latestNote={queue.indicatorsFor(helpRequestTask).latest?.notes}
      />}
      <TaskQueueFilterSheet
        queue={queue}
        activeResponsibleGroupId={activeResponsibleGroupId}
        appResponsiveStyles={appResponsiveStyles}
        members={members}
        onClose={() => setIsFiltersOpen(false)}
        setActiveResponsibleGroupId={setActiveResponsibleGroupId}
        responsibleGroups={responsibleGroups}
        subsystems={subsystems}
        themeColors={themeColors}
        visible={isFiltersOpen}
      />
      <TaskReassignModal
        appResponsiveStyles={appResponsiveStyles}
        membersById={membersById}
        onCancel={taskReassignModal.close}
        onSave={taskReassignModal.save}
        onChangeOwner={taskReassignModal.setOwnerId}
        ownerId={taskReassignModal.ownerId}
        ownerOptions={reassignOwnerOptions}
        task={taskReassignModal.task}
      />
    </WorkspacePanel>
  );
};

  return renderScreen();
}
