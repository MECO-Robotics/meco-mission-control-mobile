import { useState } from "react";
import { Pressable, View } from "react-native";

import { WorkPhotoLink } from "../worklogs/WorkPhotoLink";
import { WorkLogTimerDisplay } from "../worklogs/WorkLogTimerDisplay";
import { ActionButton } from "../../ui/ActionButton";
import { Text } from "../../i18n";
import { STATUS_LABELS } from "../../ui/constants";
import { formatDate, formatLoggedTime } from "../../ui/helpers";
import { getTaskStartActionLabel } from "../../data/taskAssignment";
import { styles } from "../../ui/styles";
import { getQaReviewTaskId, isActiveQaRequest } from "../../app/appModel";
import { StatusPill } from "../../ui/ui";
import type { DomainReference, ReadinessStatus, Risk, RiskSource, Task } from "../../types/domain";
import type { TaskScreenProps } from "./taskScreenTypes";

type TaskQueueCardContext = Pick<TaskScreenProps,
  | "appResponsiveStyles" | "assignmentFor" | "canSubmitQa"
  | "claimTask" | "workTypesById" | "editTagStyle" | "eventsById" | "workstreamsById"
  | "isCompactLayout" | "isLandscapeCardLayout" | "mechanismsById" | "milestonesById" | "membersById"
  | "openCreateQaReportEditor" | "startTaskTimer" | "taskTimer" | "openWorkLogFromTimer" | "openCreateWorkLogEditor" | "openEditTaskEditor"
  | "partInstancesById" | "partDefinitionsById" | "qaRequests" | "qaReports" | "releaseTask"
  | "requestTaskQa" | "startTask" | "subsystemsById"
  | "taskById" | "taskDependencies" | "themeColors"
  | "risks" | "setActiveTab" | "responsibleGroups"
>;

type TaskQueueCardActions = {
  onOpenHelpRequest: (task: Task) => void;
  onOpenQaReview: (task: Task) => void;
  onOpenReassign: (task: Task) => void;
};

const READINESS_ORDER: Record<ReadinessStatus, number> = {
  "not-ready": 0,
  blocked: 1,
  qa: 2,
  ready: 3,
};

function isBelowRequiredReadiness(current: ReadinessStatus | undefined, required: ReadinessStatus) {
  return current === undefined || READINESS_ORDER[current] < READINESS_ORDER[required];
}

export function TaskQueueCard({
  task,
  indicators: { flags, loggedHours, latest, photo, openFindings },
  context,
  actions,
}: {
  task: Task;
  indicators: ReturnType<TaskScreenProps["queue"]["indicatorsFor"]>;
  context: TaskQueueCardContext;
  actions: TaskQueueCardActions;
}) {
  const {
    appResponsiveStyles,
    assignmentFor,
    canSubmitQa,
    claimTask,
    workTypesById,
    workstreamsById,
    editTagStyle,
    eventsById,
    isCompactLayout,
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
  } = context;
  const [expanded, setExpanded] = useState(false);
  const showDetails = !isCompactLayout || expanded;
  const { onOpenHelpRequest, onOpenQaReview, onOpenReassign } = actions;
  const subsystemName = subsystemsById[(task.subsystemIds[0] ?? "")]?.name ?? "Unknown";
  const responsible = (row: Task) => row.ownerId ? membersById[row.ownerId]?.name ?? "Unknown owner"
    : row.assigneeIds.length ? "Assigned to " + row.assigneeIds.map(id => membersById[id]?.name ?? "Unknown member").join(", ") : "Unassigned";
  const ownerName = responsible(task);
  const workTypeName = workTypesById[task.workTypeId]?.name ?? "Unknown work type";
  const mechanismName = task.mechanismIds[0]
    ? (mechanismsById[task.mechanismIds[0]]?.name ?? "Unknown mechanism")
    : "No mechanism";
  const linkedPart = task.partInstanceIds[0]
    ? (context.partDefinitionsById[partInstancesById[task.partInstanceIds[0]]?.partDefinitionId ?? ""]?.name ?? "Unknown part")
    : "No part";
  const targetEvent = task.scheduleRefs[0] ? (eventsById[`${task.scheduleRefs[0].kind}:${task.scheduleRefs[0].id}`]?.title ?? "Schedule item") : "No schedule item";
  const openDependencies = taskDependencies.filter((edge) => {
    if (edge.taskId !== task.id || edge.dependencyType !== "hard") return false;
    if (edge.kind === "task") return taskById[edge.refId]?.status !== edge.requiredState;
    if (edge.kind === "milestone") return isBelowRequiredReadiness(milestonesById[edge.refId]?.readinessStatus, edge.requiredState);
    const partInstance = partInstancesById[edge.refId];
    return edge.requiredCondition.kind === "physical-location"
      ? partInstance?.location.kind !== edge.requiredCondition.value
      : isBelowRequiredReadiness(partInstance?.readinessStatus, edge.requiredCondition.value);
  });
  const actionableDependency = openDependencies.find((edge) => edge.kind === "task"
    ? Boolean(taskById[edge.refId])
    : edge.kind === "part-instance" ? Boolean(partInstancesById[edge.refId]) : Boolean(milestonesById[edge.refId]));
  const taskDependencyIds = new Set(taskDependencies.filter((edge) => edge.taskId === task.id).map((edge) => edge.id));
  const matchesTaskOrDependency = (reference: RiskSource | DomainReference) => {
    if (reference.kind === "task") return reference.id === task.id;
    return reference.kind === "task-dependency" && taskDependencyIds.has(reference.id);
  };
  const riskOwner = (risk: Risk) => (risk.ownerMemberId && membersById[risk.ownerMemberId]?.name) ||
    context.responsibleGroups.find(group => group.id === risk.ownerGroupId)?.name ||
    (risk.ownerMemberId || risk.ownerGroupId ? "Unknown owner" : "Unassigned");
  const linkedRisks = risks.filter(risk => risk.mitigationTaskId === task.id ||
    matchesTaskOrDependency(risk.source) || risk.relatedTargets.some(matchesTaskOrDependency));
  const blockingRisks = linkedRisks.filter(risk => risk.status !== "resolved" && risk.blocksWork &&
    risk.relatedTargets.some(ref => ref.kind === "task" && ref.id === task.id));
  const openHelp = linkedRisks.filter(risk => risk.category === "help" && risk.status !== "resolved" &&
    !blockingRisks.includes(risk) && (risk.source.kind === "task" && risk.source.id === task.id ||
      risk.relatedTargets.some(ref => ref.kind === "task" && ref.id === task.id)));
  const mitigations = linkedRisks.filter(risk => risk.status !== "resolved" &&
    risk.mitigationTaskId === task.id && !blockingRisks.includes(risk));
  const findings = openFindings.filter(finding => finding.correctiveTaskId === task.id ||
    finding.targetRefs.some(matchesTaskOrDependency) || linkedRisks.some(risk =>
      finding.riskId === risk.id || (risk.source.kind === "report" && risk.source.id === finding.reportId) ||
      (risk.source.kind === "qa-finding" && risk.source.id === finding.id)));
  const ref = task.manufacturingDetails?.part;
  const part = ref?.kind === "part-definition" ? context.partDefinitionsById[ref.partDefinitionId] : ref;
  const assignmentState = assignmentFor(task);
  const pendingQaRequest = qaRequests.find((request) =>
    isActiveQaRequest(request) &&
    request.targetRefs.some((target) => target.kind === "task" && target.id === task.id));
  const hasPendingQaRequest = Boolean(pendingQaRequest);
  const timer = taskTimer?.taskId === task.id ? taskTimer : null;
  const canLogWork = task.status !== "complete";
  const canRequestQa = task.status === "in-progress" && !flags.blocked && !hasPendingQaRequest;
  const checklistItems = task.checklistItems ?? [];
  const hasQaReport = qaReports.some((review) => getQaReviewTaskId(review) === task.id);
  const exceptionPills = [
    openDependencies.length > 0 ? (
      <StatusPill key="dependencies" label={`${openDependencies.length} dependenc${openDependencies.length === 1 ? "y" : "ies"}`} value="waiting" />
    ) : null,
    flags.blocked ? <StatusPill key="blocked" label="Blocked" value="critical" /> : null,
    flags.overdue ? <StatusPill key="overdue" label="Overdue" value="critical" /> : null,
    flags["due-soon"] ? <StatusPill key="due-soon" label="Due soon" value="waiting" /> : null,
    flags["over-estimate"] ? <StatusPill key="over-estimate" label="Over estimate" value="critical" /> : null,
    !isCompactLayout && flags.unassigned ? <StatusPill key="unassigned" label="Owner needed" value="warning" /> : null,
    flags["needs-fabrication"] ? <StatusPill key="fabrication" label="Manufacturing" value="waiting" /> : null,
    assignmentState.isClaimedByCurrentMember ? <StatusPill key="claimed-you" label="Yours" value="in-progress" /> : null,
    !isCompactLayout && assignmentState.isClaimedByOtherMember ? (
      <StatusPill key="claimed-other" label={`Claimed by ${assignmentState.ownerName}`} value="waiting" />
    ) : null,
  ].filter(Boolean);
  const renderMetaItem = (label: string, value: string) => (
    <View style={[styles.compactMetaItem, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
      <Text style={[styles.compactMetaText, { color: themeColors.subtleText }]}>{label} {value}</Text>
    </View>
  );

  return (
    <Pressable
      accessible={false}
      onPress={() => openEditTaskEditor(task)}
      style={[styles.queueRowCard, appResponsiveStyles.rowCard, isLandscapeCardLayout && styles.queueRowCardLandscape]}
    >
      <View style={isLandscapeCardLayout && styles.taskCardLandscapeContent}>
        <View style={isLandscapeCardLayout && styles.taskCardLandscapeMain}>
          <Pressable accessibilityRole="button" onPress={() => openEditTaskEditor(task)} style={styles.queueRowHeader}>
            <View style={styles.queueRowPrimaryText}>
              <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{task.title}</Text>
              <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                {isCompactLayout ? `${ownerName} · Due ${formatDate(task.dueDate)}` : `${subsystemName} - ${workTypeName}`}
              </Text>
            </View>
            <Text style={editTagStyle}>EDIT</Text>
          </Pressable>
          {showDetails && task.summary ? <Text numberOfLines={isLandscapeCardLayout ? 3 : 2} style={[styles.queueRowBody, appResponsiveStyles.rowBody]}>{task.summary}</Text> : null}
          <View style={styles.queuePillRow}>
            <StatusPill label={STATUS_LABELS[task.status]} value={task.status} />
            <StatusPill label={`${task.priority} priority`} value={task.priority} />
            {isCompactLayout && exceptionPills}
          </View>
          {!isCompactLayout && exceptionPills.length > 0 ? <View style={styles.queuePillRow}>{exceptionPills}</View> : null}
          {showDetails && <View style={styles.compactMetaGrid}>
            {isCompactLayout ? renderMetaItem(subsystemName, `· ${workTypeName}`) : renderMetaItem("Owner", ownerName)}
            {task.workstreamIds.length ? renderMetaItem("Workstreams", task.workstreamIds.map((id) => workstreamsById[id]?.name ?? "Unknown workstream").join(", ")) : null}
            {!isCompactLayout && renderMetaItem("Due", formatDate(task.dueDate))}
            {renderMetaItem("Logged", `${formatLoggedTime(loggedHours)} / Est ${task.estimatedHours.toFixed(1)}h`)}
          </View>}
        </View>
        {isLandscapeCardLayout && showDetails ? (
          <View style={styles.taskCardLandscapeAside}>
            <View style={styles.compactMetaGrid}>
              {renderMetaItem("Milestone", targetEvent)}
              {renderMetaItem("Mechanism", mechanismName)}
              {renderMetaItem("Part", linkedPart)}
            </View>
          </View>
        ) : null}
      </View>

      {latest && <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]} numberOfLines={showDetails ? undefined : 1}>
        {formatDate(latest.date)} · {latest.notes}
      </Text>}
      {openHelp.map(risk => <Text key={risk.id} style={[styles.queueMetaLine, appResponsiveStyles.metaLine]} numberOfLines={showDetails ? undefined : 2}>
        Help requested · {riskOwner(risk)} · {risk.detail}
      </Text>)}
      {photo && <WorkPhotoLink url={photo.photoUrl} label={`View work photo · ${formatDate(photo.date)}`} />}
      {showDetails && <>
        {part && <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
          Part {part.partNumber}{part.revision && " · Rev " + part.revision}
        </Text>}
        {mitigations.map(risk => <View key={risk.id}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>This task addresses · {risk.title} · {riskOwner(risk)}</Text>
          <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>{risk.detail}</Text>
        </View>)}
        {findings.map(finding => <Text key={finding.id} style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
          Linked QA · {finding.status} · {finding.title}
        </Text>)}
      </>}

      {flags.blocked ? (
        <View style={[styles.calloutBox, appResponsiveStyles.calloutBox]}>
          <Text style={[styles.calloutTitle, appResponsiveStyles.calloutTitle]}>Blocked by unresolved work</Text>
          {showDetails && openDependencies.length > 0 ? (
            <Text style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>Review the unresolved hard dependency.</Text>
          ) : null}
          {blockingRisks.length > 0 ? blockingRisks.map((risk) => {
            const followup = risk.mitigationTaskId && risk.mitigationTaskId !== task.id ? taskById[risk.mitigationTaskId] : undefined;
            return <View key={risk.id}>
              <Text style={[styles.calloutTitle, appResponsiveStyles.calloutTitle]}>{risk.title} · {riskOwner(risk)}</Text>
              {followup && <Text style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>
                Follow-up · {followup.title} · {responsible(followup)}
              </Text>}
              {showDetails && <Text style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>{risk.detail}</Text>}
            </View>;
          }) : openDependencies.length === 0 ? (
            <Text style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>No linked blocker details are available.</Text>
          ) : null}
          {actionableDependency || blockingRisks.length > 0 ? <View style={styles.quickActionRow}>
            {blockingRisks.length > 0 && <ActionButton onPress={() => setActiveTab("work-risks")} variant="quick" responsiveStyles={appResponsiveStyles}>View risks</ActionButton>}
            {actionableDependency && <ActionButton onPress={() => {
              const dependency = actionableDependency;
              if (dependency.kind === "task") {
                const blockingTask = taskById[dependency.refId];
                if (blockingTask) openEditTaskEditor(blockingTask);
              } else if (dependency.kind === "part-instance") {
                if (partInstancesById[dependency.refId]) setActiveTab("resources-parts");
              } else if (milestonesById[dependency.refId]) setActiveTab("work-schedule");
            }} variant="quick" responsiveStyles={appResponsiveStyles}>
              {actionableDependency.kind === "task" ? "Open blocking task"
                : actionableDependency.kind === "part-instance" ? "View part inventory"
                  : "View schedule"}
            </ActionButton>}
          </View> : null}
        </View>
      ) : null}

      {showDetails && checklistItems.length > 0 ? (
        <View style={[styles.calloutBox, appResponsiveStyles.calloutBox]}>
          <Text style={[styles.calloutTitle, appResponsiveStyles.calloutTitle]}>Checklist</Text>
          {checklistItems.map((item, index) => <Text key={index} style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>- {item}</Text>)}
        </View>
      ) : null}

      {(showDetails || !flags.blocked) && openDependencies.length > 0 ? (
        <View style={[styles.calloutBox, appResponsiveStyles.calloutBox]}>
          <Text style={[styles.calloutTitle, appResponsiveStyles.calloutTitle]}>Waiting on dependencies</Text>
          <View style={styles.quickActionRow}>
            {openDependencies.map((dependency) => {
              if (dependency.kind === "task") {
                const blockingTask = taskById[dependency.refId];
                const dependencyOwner = blockingTask ? responsible(blockingTask) : "Unavailable";
                const dependencySubsystem = blockingTask ? subsystemsById[(blockingTask.subsystemIds[0] ?? "")]?.name ?? "Unknown subsystem" : "Unavailable";
                return (
                  <Pressable key={dependency.id} onPress={() => { if (blockingTask) openEditTaskEditor(blockingTask); }}
                    style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, { alignItems: "flex-start", gap: 2, maxWidth: "100%" }]}>
                    <Text numberOfLines={2} style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>{blockingTask?.title ?? `Blocking task unavailable (${dependency.refId})`}</Text>
                    <Text numberOfLines={2} style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>
                      {blockingTask ? `${STATUS_LABELS[blockingTask.status]} · required ${dependency.requiredState} · due ${formatDate(blockingTask.dueDate)} · ${dependencySubsystem} · ${dependencyOwner}` : `Required status: ${dependency.requiredState} · Current status: unavailable`}
                    </Text>
                  </Pressable>
                );
              }
              if (dependency.kind === "milestone") {
                const milestone = milestonesById[dependency.refId];
                return (
                  <Pressable key={dependency.id} onPress={() => { if (milestone) setActiveTab("work-schedule"); }}
                    style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, { alignItems: "flex-start", gap: 2, maxWidth: "100%" }]}>
                    <Text numberOfLines={2} style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>{milestone?.title ?? `Milestone unavailable (${dependency.refId})`}</Text>
                    <Text numberOfLines={2} style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>
                      {`Required readiness: ${dependency.requiredState} · Current readiness: ${milestone?.readinessStatus ?? "unavailable"}${milestone ? ` · Milestone status: ${milestone.status}` : ""}`}
                    </Text>
                  </Pressable>
                );
              }
              const partInstance = partInstancesById[dependency.refId];
              const partDefinition = partInstance ? context.partDefinitionsById[partInstance.partDefinitionId] : undefined;
              const required = dependency.requiredCondition;
              const current = required.kind === "physical-location"
                ? partInstance
                  ? partInstance.location.kind === "stock" || partInstance.location.kind === "repair"
                    ? `${partInstance.location.kind} · ${partInstance.location.location}`
                    : partInstance.location.kind === "installed"
                      ? `installed · ${subsystemsById[partInstance.location.subsystemId]?.name ?? partInstance.location.subsystemId}${partInstance.location.mechanismId ? ` / ${mechanismsById[partInstance.location.mechanismId]?.name ?? partInstance.location.mechanismId}` : ""}`
                      : partInstance.location.kind
                  : "unavailable"
                : partInstance?.readinessStatus ?? "unavailable";
              const label = partInstance
                ? `${partDefinition?.name ?? `Part definition unavailable (${partInstance.partDefinitionId})`} · instance ${partInstance.id}`
                : `Part instance unavailable (${dependency.refId})`;
              return (
                <Pressable key={dependency.id} onPress={() => { if (partInstance) setActiveTab("resources-parts"); }}
                  style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, { alignItems: "flex-start", gap: 2, maxWidth: "100%" }]}>
                  <Text numberOfLines={2} style={[styles.quickActionButtonLabel, appResponsiveStyles.quickActionButtonLabel]}>{label}</Text>
                  <Text numberOfLines={2} style={[styles.calloutBody, appResponsiveStyles.calloutBody]}>
                    {`Required ${required.kind === "physical-location" ? "physical location" : "derived readiness"}: ${required.value} · Current ${required.kind === "physical-location" ? "physical location" : "derived readiness"}: ${current}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={styles.quickActionRow}>
        {timer ? <>
          <ActionButton onPress={openWorkLogFromTimer} variant="quick" responsiveStyles={appResponsiveStyles}>
            {timer.isPaused ? "Review time" : "Stop & review"}
          </ActionButton>
          <ActionButton onPress={() => setActiveTab("work-activity")} variant="quick" responsiveStyles={appResponsiveStyles}>
            {timer.isPaused ? "Paused " : "Timer "}<WorkLogTimerDisplay timer={timer} />
          </ActionButton>
        </> : null}
        {showDetails && assignmentState.canClaim ? <ActionButton onPress={() => { void claimTask(task); }} variant="quick" responsiveStyles={appResponsiveStyles}>Claim only</ActionButton> : null}
        {assignmentState.canStartWork && (!task.ownerId || task.status === "not-started") ? <ActionButton onPress={() => { void startTask(task); }} variant="quick" responsiveStyles={appResponsiveStyles}>{getTaskStartActionLabel(task)}</ActionButton> : null}
        {showDetails && assignmentState.canRelease ? <ActionButton onPress={() => { void releaseTask(task); }} variant="quick" responsiveStyles={appResponsiveStyles}>Release</ActionButton> : null}
        {showDetails && assignmentState.canReassign ? <ActionButton onPress={() => onOpenReassign(task)} variant="quick" responsiveStyles={appResponsiveStyles}>Reassign</ActionButton> : null}
        {canLogWork && startTaskTimer ? <ActionButton onPress={() => startTaskTimer(task.id)} variant="quick" responsiveStyles={appResponsiveStyles}>Start timer</ActionButton> : null}
        {canLogWork ? <ActionButton onPress={() => openCreateWorkLogEditor(task.id)} variant="quick" responsiveStyles={appResponsiveStyles}>Log work</ActionButton> : null}
        {canRequestQa ? <ActionButton onPress={() => { void requestTaskQa(task); }} variant="quick" responsiveStyles={appResponsiveStyles}>Request QA</ActionButton> : null}
        {canSubmitQa && task.status === "waiting-for-qa" ? (
          <ActionButton accessibilityRole="button"
            onPress={() => openCreateQaReportEditor(task.id, pendingQaRequest?.id)}
            variant="quick" responsiveStyles={appResponsiveStyles}>Write QA report</ActionButton>
        ) : null}
        {task.status === "in-progress" ? <ActionButton onPress={() => onOpenHelpRequest(task)} variant="quick" responsiveStyles={appResponsiveStyles}>Need help</ActionButton> : null}
        {showDetails && hasQaReport ? <ActionButton onPress={() => onOpenQaReview(task)} variant="quick" responsiveStyles={appResponsiveStyles}>QA report</ActionButton> : null}
        {isCompactLayout && (
          <ActionButton variant="quick" responsiveStyles={appResponsiveStyles}
            accessibilityRole="button" accessibilityState={{ expanded }}
            accessibilityLabel={`${expanded ? "Hide details" : "Details and actions"} for ${task.title}`}
            onPress={() => setExpanded(current => !current)}>
            {expanded ? "Less" : "More"}
          </ActionButton>
        )}
      </View>
    </Pressable>
  );
}
