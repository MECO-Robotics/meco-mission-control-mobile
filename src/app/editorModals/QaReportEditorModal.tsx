import { Callout } from "../../ui/Callout";
import { ParticipantField } from "../../ui/editorFieldWidgets";
import type { Dispatch, SetStateAction } from "react";

import { QA_RESULT_OPTIONS } from "../../ui/constants";
import type { Option, QaReportDraft } from "../../ui/types";
import { DropdownField, EditorModal, ModalField, ToggleField } from "../../ui/ui";
import type { ResponsiveScreenStyles } from "../../screens/types";

type QaReportEditorModalProps = {
  appResponsiveStyles: Pick<ResponsiveScreenStyles, "calloutBody" | "calloutBox" | "calloutTitle">;
  canMentorApprove: boolean;
  onCancel: () => void;
  onSave: () => void;
  qaReportDraft: QaReportDraft;
  qaReportEditorMode: string | null;
  qaReportError: string | null;
  requestSubject: string | null;
  setQaReportDraft: Dispatch<SetStateAction<QaReportDraft>>;
  setQaReportError: (value: string | null) => void;
  taskOptions: Option[];
  memberOptions: Option[];
  projectOptions: Option[] | null;
};

export function QaReportEditorModal({
  appResponsiveStyles,
  canMentorApprove,
  onCancel,
  onSave,
  qaReportDraft,
  qaReportEditorMode,
  qaReportError,
  requestSubject,
  setQaReportDraft,
  setQaReportError,
  taskOptions,
  memberOptions,
  projectOptions,
}: QaReportEditorModalProps) {
  return (
    <EditorModal
      onCancel={onCancel}
      onSave={onSave}
      saveLabel="Save QA report"
      title="QA report"
      visible={Boolean(qaReportEditorMode)}
    >
      {qaReportError ? (
        <Callout
          body={qaReportError}
          title="QA report could not be saved"
          responsiveStyles={appResponsiveStyles}
        />
      ) : null}
      {requestSubject ? <Callout title="QA request" body={requestSubject} responsiveStyles={appResponsiveStyles} /> : <DropdownField
        clearLabel="No task"
        label="Task"
        onChange={(value) => {
          setQaReportDraft((current) => ({ ...current, taskId: value }));
          setQaReportError(null);
        }}
        options={taskOptions}
        placeholder="Select task"
        value={qaReportDraft.taskId}
      />}
      {projectOptions && <DropdownField
        label="Project"
        onChange={(projectId) => {
          setQaReportDraft((current) => ({ ...current, projectId }));
          setQaReportError(null);
        }}
        options={projectOptions}
        placeholder="Select project"
        value={qaReportDraft.projectId}
      />}
      <DropdownField
        label="Result"
        onChange={(value) => {
          setQaReportError(null);
          setQaReportDraft((current) => ({ ...current, result: value as QaReportDraft["result"] }));
        }}
        options={QA_RESULT_OPTIONS}
        value={qaReportDraft.result}
      />
      <ParticipantField
        options={memberOptions}
        value={qaReportDraft.participantIdsText}
        onChange={(value) => {
          setQaReportDraft((current) => ({ ...current, participantIdsText: value }));
          setQaReportError(null);
        }}
      />
      <ModalField
        label="Notes"
        multiline
        onChangeText={(value) => {
          setQaReportDraft((current) => ({ ...current, notes: value }));
          setQaReportError(null);
        }}
        placeholder="Inspection result, evidence, and follow-up"
        value={qaReportDraft.notes}
      />
      <ModalField
        label="Evidence / references"
        multiline
        onChangeText={(value) => {
          setQaReportDraft((current) => ({ ...current, evidenceNotes: value }));
          setQaReportError(null);
        }}
        placeholder="Photo links, notebook page, test run ID, video, or file reference"
        value={qaReportDraft.evidenceNotes}
      />
      {canMentorApprove ? <>
        <ToggleField
          label="Mentor approved"
          onToggle={(value) => {
            setQaReportError(null);
            setQaReportDraft((current) => ({ ...current, mentorApproved: value }));
          }}
          value={qaReportDraft.mentorApproved}
        />
        {Boolean(qaReportDraft.taskId) && qaReportDraft.mentorApproved && qaReportDraft.result !== "pass" ? <ModalField
          label="Follow-up task title"
          onChangeText={(value) => {
            setQaReportError(null);
            setQaReportDraft((current) => ({ ...current, followUpTaskTitle: value }));
          }}
          placeholder="Leave blank to create one automatically"
          value={qaReportDraft.followUpTaskTitle}
        /> : null}
      </> : null}
    </EditorModal>
  );
}
