import { Callout } from "../../ui/Callout";
import { ActionButton } from "../../ui/ActionButton";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { Text } from "../../i18n";
import { buildHelpRequestDisplayRows } from "../../data/helpRequests";
import { eligibleTaskMentors } from "../../data/taskPeople";
import { formatDateTime } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import {
  DropdownField,
  EmptyState,
  EditorModal,
  ModalField,
  StatusPill,
  WorkspacePanel,
} from "../../ui/ui";

import type { Task } from "../../types/domain";
import type { AppScreenProps } from "../types";
import { QaReviewDetail } from "./QaReviewDetail";
import { getQaReviewTaskId, isActiveQaRequest } from "../../app/appModel";
import { isUnverifiedLegacyQaReview, sortQaReviews } from "./qaReviewOrdering";

const formatQaStatus = (value: string) =>
  value
    .split("-")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");

export function QaActivity(props: AppScreenProps & { mode: "pending" | "history" | "help" }) {
  const {
    appResponsiveStyles,
    canSubmitQa,
    createQaRequest,
    helpRequests,
    membersById,
    partDefinitionsById,
    openCreateQaReportEditor,
    qaRequests,
    qaReports,
    rosterMentors,
    taskById,
    taskDependencies,
    tasks,
    workLogs,
  } = props;
  const [isQaRequestOpen, setIsQaRequestOpen] = useState(false);
  const initialRequest = {
    projectId: props.projects[0]?.id ?? "",
    taskId: "",
    subject: "",
    mentorId: rosterMentors[0]?.id ?? "",
  };
  const [qaRequestDraft, setQaRequestDraft] = useState(initialRequest);
  const [selectedQaReviewId, setSelectedQaReviewId] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const selectedTask = taskById[qaRequestDraft.taskId];
  const reviewersFor = (task?: Task) => task
    ? eligibleTaskMentors(rosterMentors, props.projects.find((project) => project.id === task.projectId)?.seasonId)
    : rosterMentors;
  const reviewers = reviewersFor(selectedTask);
  const mentorOptions = reviewers.map((mentor) => ({ id: mentor.id, name: mentor.name }));
  const taskOptions = tasks.map((task) => ({ id: task.id, name: task.title }));
  const workLogsById = Object.fromEntries(
    workLogs.map((workLog) => [workLog.id, workLog]),
  );
  const helpRequestRows = buildHelpRequestDisplayRows({
    helpRequests,
    membersById,
    taskById,
    workLogsById,
  });
  const subject = qaRequestDraft.subject.trim() || selectedTask?.title.trim() || "";
  const projectId = selectedTask?.projectId ?? qaRequestDraft.projectId;
  const validationError = qaRequestDraft.taskId && !selectedTask ? "Choose an available task or clear the task selection."
    : !props.projects.some((project) => project.id === projectId) ? "Choose a project for the QA request."
    : subject.length < 2 ? "Describe what needs QA in at least two characters."
    : !reviewers.some((member) => member.id === qaRequestDraft.mentorId) ? "Choose a mentor reviewer."
    : null;
  const requestError = validationError ?? props.syncError;
  const selectedQaReview = qaReports.find((review) => review.id === selectedQaReviewId);
  const sortedQaReviews = useMemo(() => sortQaReviews(qaReports, taskById, taskDependencies), [qaReports, taskById, taskDependencies]);
  const activeQaRequests = qaRequests.filter(isActiveQaRequest);
  const submitQaRequest = async () => {
    setSubmitAttempted(true);
    if (validationError) return;
    const saved = await createQaRequest({
      subject, projectId, mentorId: qaRequestDraft.mentorId,
      targetRefs: selectedTask ? [{ kind: "task", id: selectedTask.id }] : [],
    });
    if (!saved) return;
    setSubmitAttempted(false);
    setQaRequestDraft(initialRequest);
    setIsQaRequestOpen(false);
  };

const renderScreen = () => {
  return (
    <WorkspacePanel
      title={props.mode === "pending" ? "Pending QA" : props.mode === "history" ? "QA results" : "Help requests"}
      subtitle={props.mode === "pending" ? "Requests awaiting review." : props.mode === "history" ? "Review outcomes, evidence, and follow-up." : "Requests for mentor support."}
      actions={props.mode === "pending" ?
        <ActionButton
          onPress={() => { setSubmitAttempted(false); setIsQaRequestOpen(true); }}
          variant="primary"
          responsiveStyles={appResponsiveStyles}
        >
          Request QA
        </ActionButton> : undefined
      }
    >

      <EditorModal
        onCancel={() => setIsQaRequestOpen(false)}
        onSave={submitQaRequest}
        saveLabel="Submit request"
        title="Request QA"
        visible={isQaRequestOpen}
      >
        <View style={styles.queueRowHeader}>
          <View style={styles.queueRowPrimaryText}>
            <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
              Add the item that needs review and choose the mentor reviewer.
            </Text>
          </View>
        </View>
        {submitAttempted && requestError ? <Text accessibilityRole="alert">{requestError}</Text> : null}
        <DropdownField
          clearLabel="No linked task"
          label="Linked task"
          onChange={(value) => {
            const task = tasks.find((candidate) => candidate.id === value);

            setQaRequestDraft((current) => ({
              ...current,
              taskId: value,
              mentorId: reviewersFor(task).some((mentor) => mentor.id === current.mentorId) ? current.mentorId : "",
              subject: task ? task.title : current.subject,
            }));
          }}
          options={taskOptions}
          placeholder="Select task"
          value={qaRequestDraft.taskId}
        />
        {!selectedTask ? <DropdownField
          label="Project"
          onChange={(value) => setQaRequestDraft((current) => ({ ...current, projectId: value }))}
          options={props.projects.map((project) => ({ id: project.id, name: project.name }))}
          placeholder="Select project"
          value={qaRequestDraft.projectId}
        /> : null}
        <ModalField
          label="What needs QA"
          multiline
          onChangeText={(value) =>
            setQaRequestDraft((current) => ({ ...current, subject: value }))
          }
          placeholder="Describe the task, part, code change, or evidence that needs QA"
          value={qaRequestDraft.subject}
        />
        <DropdownField
          clearLabel="No mentor"
          label="Mentor reviewer"
          onChange={(value) =>
            setQaRequestDraft((current) => ({ ...current, mentorId: value }))
          }
          options={mentorOptions}
          placeholder="Select mentor"
          value={qaRequestDraft.mentorId}
        />
      </EditorModal>

      <QaReviewDetail review={selectedQaReview ?? null} membersById={membersById} partDefinitionsById={partDefinitionsById} onClose={() => setSelectedQaReviewId(null)} />

      {props.mode === "help" ? <>
      <Text style={[styles.subsectionLabel, appResponsiveStyles.subsectionLabel]}>Help requests</Text>
      <View style={styles.reportGrid}>
        {helpRequestRows.map((request) => (
          <View key={request.id} style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
            <View style={styles.queueRowHeader}>
              <View style={styles.queueRowPrimaryText}>
                <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>
                  {request.taskTitle}
                </Text>
                <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                  Mentor assigned: {request.mentorName}
                </Text>
              </View>
              <StatusPill label={formatQaStatus(request.status)} value={request.status} />
            </View>
            <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
              Student requested: {request.requesterName}
            </Text>
            <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
              Work log: {request.workLogLabel}
            </Text>
            <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
              Requested {formatDateTime(request.createdAt)}
            </Text>
            <Text style={[styles.queueRowBody, appResponsiveStyles.rowBody]}>
              {request.reason}
            </Text>
          </View>
        ))}
      </View>
      {helpRequestRows.length === 0 ? <EmptyState text="No help requests are waiting yet." /> : null}

      </> : null}
      {props.mode === "pending" ? <>
      <Text style={[styles.subsectionLabel, appResponsiveStyles.subsectionLabel]}>QA requests</Text>
      <View style={styles.reportGrid}>
        {activeQaRequests.map((request) => {
          const mentor = request.mentorId ? membersById[request.mentorId]?.name ?? "Unknown mentor" : "Unassigned mentor";
          const requester = request.requestedById
            ? membersById[request.requestedById]?.name
            : null;
          const requesterLabel = requester ?? "Unknown student";
          const linkedTaskId = request.targetRefs.find((target) => target.kind === "task")?.id;
          const linkedTask = linkedTaskId ? taskById[linkedTaskId] : null;
          const canWriteReport = canSubmitQa && (!linkedTaskId || Boolean(linkedTask));

          return (
            <View key={request.id} style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
              <View style={styles.queueRowHeader}>
                <View style={styles.queueRowPrimaryText}>
                  <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{request.subject}</Text>
                  <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                    Mentor assigned: {mentor}
                  </Text>
                </View>
                <StatusPill label={formatQaStatus(request.status)} value={request.status} />
              </View>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                Student requested: {requesterLabel}
              </Text>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                QA status: {formatQaStatus(request.status)}
              </Text>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                Task: {linkedTask?.title ?? "Not linked"}
              </Text>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                Requested {formatDateTime(request.createdAt)}
              </Text>
              <View style={styles.quickActionRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canWriteReport }}
                  disabled={!canWriteReport}
                  onPress={() => {
                    if (canWriteReport) {
                      openCreateQaReportEditor(linkedTaskId ?? "", request.id);
                    }
                  }}
                  style={[
                    styles.quickActionButton,
                    !canWriteReport ? { opacity: 0.45 } : null,
                    appResponsiveStyles.quickActionButton,
                  ]}
                >
                  <Text style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>
                    Write report
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
      {activeQaRequests.length === 0 ? <EmptyState text="No QA requests are waiting yet." /> : null}

      </> : null}
      {props.mode === "history" ? <>
      <Text style={[styles.subsectionLabel, appResponsiveStyles.subsectionLabel]}>QA reports</Text>
      <View style={styles.reportGrid}>
        {sortedQaReviews.map((review) => {
          const people = review.participantIds
            .map((participantId) => membersById[participantId]?.name)
            .filter((name): name is string => Boolean(name))
            .join(", ");
          const requester =
            review.requestedById && membersById[review.requestedById]
              ? membersById[review.requestedById].name
              : people || "No participants";
          return (
            <Pressable
              key={review.id}
              onPress={() => setSelectedQaReviewId(review.id)}
              style={[styles.queueRowCard, appResponsiveStyles.rowCard]}
            >
              <View style={styles.queueRowHeader}>
                <View style={styles.queueRowPrimaryText}>
                  <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{review.summary || getQaReviewTaskId(review) || "QA report"}</Text>
                  <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                    {requester} - {review.status}{isUnverifiedLegacyQaReview(review) ? " · legacy review order unverified" : ""}
                  </Text>
                </View>
                <StatusPill label={formatQaStatus(review.result)} value={review.result} />
              </View>
              <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                Observed {formatDateTime(review.createdAt)}
              </Text>
              <Text style={[styles.queueRowBody, appResponsiveStyles.rowBody]}>{review.notes}</Text>
              {review.evidenceNotes ? (
                <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
                  Evidence: {review.evidenceNotes}
                </Text>
              ) : null}
              {review.result === "iteration-worthy" ? (
                <Callout
                  responsiveStyles={appResponsiveStyles}
                  title="Iteration"
                  body="This finding should create or anchor a design iteration."
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {sortedQaReviews.length === 0 ? <EmptyState text="No QA results yet." /> : null}
      </> : null}
    </WorkspacePanel>
  );
};

  return renderScreen();
}
