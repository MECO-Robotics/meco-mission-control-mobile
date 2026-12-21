import { useRef } from "react";
import type { Member, Project, QaReport, QaRequest, Task } from "../../types/domain";
import type { QaReportDraft } from "../../ui/types";
import { isTaskReadyForQaPass } from "../../data/taskReadiness";
import { splitList } from "../../ui/helpers";
import { getClientErrorMessage, resolveActiveQaRequest } from "../appModel";
import { useEditorDraft } from "./useEditorDraft";

function buildDraft(taskId = "", participantIdsText = ""): QaReportDraft {
  return {
    taskId, participantIdsText, projectId: "", result: "pass", mentorApproved: false,
    notes: "", evidenceNotes: "", followUpTaskTitle: "",
  };
}

type Inputs = {
  tasks: Task[];
  qaRequests: QaRequest[];
  projects: Project[];
  membersById: Record<string, Member>;
  signedInMemberId: string | null;
  canSubmitQa: boolean;
  canReview: boolean;
  submit: (payload: Omit<QaReport, "id"> & { followUpTaskTitle?: string }, linkedRequestId: string | undefined, onAcknowledged: () => void) => Promise<void>;
};

export function useQaReportEditor({ tasks, qaRequests, projects, membersById, signedInMemberId, canSubmitQa, canReview, submit }: Inputs) {
  const { view, open: openDraft, setError } = useEditorDraft(buildDraft);
  // Opening a replacement draft retires only the previous editor's callbacks.
  const current = useRef({ key: 0, saving: false });
  const instance = current.current;
  const close = () => {
    current.current = { key: current.current.key + 1, saving: false };
    view.close();
  };
  const { draft, id: activeQaRequestId } = view;
  const linkedQaRequest = resolveActiveQaRequest(qaRequests, draft.taskId, activeQaRequestId);
  const needsProject = Boolean(activeQaRequestId && linkedQaRequest && !linkedQaRequest.projectId && !draft.taskId);
  const requestSubject = activeQaRequestId ? linkedQaRequest?.subject ?? "Selected QA request" : null;

  const open = (taskId = "", requestId?: string) => {
    if (!canSubmitQa) return;
    const request = resolveActiveQaRequest(qaRequests, taskId, requestId);
    const participant = (request?.requestedById && membersById[request.requestedById]?.id) || signedInMemberId || "";
    current.current = { key: current.current.key + 1, saving: false };
    openDraft(buildDraft(taskId, participant), requestId);
  };

  const save = async () => {
    if (!view.visible || current.current !== instance || instance.saving) return;
    if (!canSubmitQa) { setError("Only leads, mentors, and admins can submit QA reports."); return; }
    const task = tasks.find((item) => item.id === draft.taskId);
    if (activeQaRequestId && !linkedQaRequest) {
      setError("This QA request is no longer active for this selection. Reopen the current request before saving.");
      return;
    }
    const projectId = needsProject
      ? projects.find((project) => project.id === draft.projectId)?.id
      : task?.projectId ?? linkedQaRequest?.projectId;
    const participants = splitList(draft.participantIdsText);
    if (participants.some((id) => !membersById[id])) {
      setError("Choose participants from the current roster."); return;
    }

    const missingFields = [
      !projectId ? (needsProject ? "a project" : "a task") : null,
      participants.length === 0 ? "participants" : null,
      !draft.notes.trim() ? "notes" : null,
    ].filter((field): field is string => Boolean(field));

    if (missingFields.length > 0 || !projectId) {
      setError(`Add ${missingFields.join(", ")} before saving this QA report.`);
      return;
    }

    const reviewed = draft.mentorApproved && canReview;
    if (task && reviewed && draft.result === "pass" && !isTaskReadyForQaPass(task)) {
      setError(
        "A pass report can only complete a task that is waiting for QA with no blockers or unfinished dependencies.",
      );
      return;
    }

    const targetRefs: QaReport["targetRefs"] = linkedQaRequest
      ? [...linkedQaRequest.targetRefs, { kind: "qa-request", id: linkedQaRequest.id }]
      : [{ kind: "task", id: draft.taskId }];
    instance.saving = true;
    setError(null);
    try {
      await submit({
        projectId,
        reportType: "qa",
        createdAt: new Date().toISOString(),
        targetRefs,
        participantIds: participants,
        result: draft.result,
        summary: linkedQaRequest?.subject ?? draft.notes.trim(),
        notes: draft.notes.trim(),
        evidenceNotes: draft.evidenceNotes.trim(),
        photoUrl: draft.photoUrl,
        followUpTaskTitle: task && reviewed && draft.result !== "pass" ? draft.followUpTaskTitle.trim() : undefined,
        createdByMemberId: signedInMemberId,
        mentorId: linkedQaRequest?.mentorId ?? null,
        requestedById: linkedQaRequest?.requestedById ?? signedInMemberId,
        status: reviewed ? "reviewed" : "submitted",
        reviewedById: null,
        reviewedAt: null,
      }, linkedQaRequest?.id, () => { if (current.current === instance) close(); });
    } catch (error) {
      if (current.current === instance) setError(getClientErrorMessage(error));
    } finally {
      instance.saving = false;
    }
  };

  const { visible, error, updateDraft } = view;
  return { draftKey: instance.key, draft, visible, error, close, updateDraft, open, save, canReview, needsProject, requestSubject };
}
