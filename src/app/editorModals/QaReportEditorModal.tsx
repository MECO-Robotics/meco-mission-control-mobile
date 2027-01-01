import { View } from "react-native";
import type { WorkLog } from "../../types/domain";
import { WorkPhotoLink } from "../../screens/worklogs/WorkPhotoLink";
import { ActionButton } from "../../ui/ActionButton";
import { formatDate } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import { Callout } from "../../ui/Callout";
import { ParticipantField } from "../../ui/editorFieldWidgets";
import type { useQaReportEditor } from "./useQaReportEditor";

import { QA_RESULT_OPTIONS } from "../../ui/constants";
import type { Option, QaReportDraft } from "../../ui/types";
import { DropdownField, EditorModal, ModalField, ToggleField } from "../../ui/ui";
import type { ResponsiveScreenStyles } from "../../screens/types";

type QaReportEditorModalProps = {
  workPhoto?: WorkLog;
  appResponsiveStyles: Pick<ResponsiveScreenStyles, "calloutBody" | "calloutBox" | "calloutTitle">;
  editor: ReturnType<typeof useQaReportEditor>;
  taskOptions: Option[];
  memberOptions: Option[];
  projectOptions: Option[];
};

export function QaReportEditorModal({
  appResponsiveStyles,
  editor,
  workPhoto,
  taskOptions,
  memberOptions,
  projectOptions,
}: QaReportEditorModalProps) {
  const { draft, error, requestSubject, updateDraft } = editor;
  return (
    <EditorModal
      key={editor.draftKey}
      onCancel={editor.close}
      onSave={editor.save}
      saveLabel="Save QA report"
      title="QA report"
      visible={editor.visible}
    >
      {error ? (
        <Callout
          body={error}
          title="QA report could not be saved"
          responsiveStyles={appResponsiveStyles}
        />
      ) : null}
      {requestSubject ? <Callout title="QA request" body={requestSubject} responsiveStyles={appResponsiveStyles} /> : <DropdownField
        clearLabel="No task"
        label="Task"
        onChange={(taskId) => { if (taskId !== draft.taskId) updateDraft({ taskId, photoUrl: undefined }); }}
        options={taskOptions}
        placeholder="Select task"
        value={draft.taskId}
      />}
      {editor.needsProject && <DropdownField
        label="Project"
        onChange={(projectId) => updateDraft({ projectId })}
        options={projectOptions}
        placeholder="Select project"
        value={draft.projectId}
      />}
      <DropdownField
        label="Result"
        onChange={(value) => updateDraft({ result: value as QaReportDraft["result"] })}
        options={QA_RESULT_OPTIONS}
        value={draft.result}
      />
      <ParticipantField
        options={memberOptions}
        value={draft.participantIdsText}
        onChange={(value) => updateDraft({ participantIdsText: value })}
      />
      <ModalField
        label="Notes"
        multiline
        onChangeText={(value) => updateDraft({ notes: value })}
        placeholder="Inspection result, evidence, and follow-up"
        value={draft.notes}
      />
      {(draft.photoUrl || workPhoto?.photoUrl) && <View style={styles.quickActionRow}>
        <WorkPhotoLink url={draft.photoUrl || workPhoto?.photoUrl} label={draft.photoUrl ? "View QA photo" : "View work photo"} />
        <ActionButton variant="quick" responsiveStyles={{}}
          onPress={() => updateDraft({ photoUrl: draft.photoUrl ? undefined : workPhoto?.photoUrl })}>
          {draft.photoUrl ? "Remove QA photo" : "Use work photo · " + formatDate(workPhoto?.date ?? null)}
        </ActionButton>
      </View>}
      <ModalField
        label="Evidence / references"
        multiline
        onChangeText={(value) => updateDraft({ evidenceNotes: value })}
        placeholder="Photo links, notebook page, test run ID, video, or file reference"
        value={draft.evidenceNotes}
      />
      {editor.canReview ? <>
        <ToggleField
          label="Mentor approved"
          onToggle={(value) => updateDraft({ mentorApproved: value })}
          value={draft.mentorApproved}
        />
        {Boolean(draft.taskId) && draft.mentorApproved && draft.result !== "pass" ? <ModalField
          label="Follow-up task title"
          onChangeText={(value) => updateDraft({ followUpTaskTitle: value })}
          placeholder="Leave blank to create one automatically"
          value={draft.followUpTaskTitle}
        /> : null}
      </> : null}
    </EditorModal>
  );
}
