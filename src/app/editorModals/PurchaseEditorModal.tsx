import { Text } from "../../i18n";
import { Callout } from "../../ui/Callout";
import type { usePurchaseEditor } from "./usePurchaseEditor";
import { DropdownField, EditorModal, ModalField } from "../../ui/ui";
import type { ResponsiveScreenStyles } from "../../screens/types";

type Props = { editor: ReturnType<typeof usePurchaseEditor>; appResponsiveStyles: Pick<ResponsiveScreenStyles, "calloutBody" | "calloutBox" | "calloutTitle"> };
export function PurchaseEditorModal({ editor, appResponsiveStyles }: Props) {
  const { draft, id, visible, error, close, save, deletePurchase, updateDraft, taskOptions, vendorOptions, materialOptions, canManageProtectedFields } = editor;
  const { locked } = editor;
  if (editor.needsReview) return <EditorModal title="Purchase changed" visible={visible} onCancel={close}
    onSave={editor.reload ?? close} saveLabel={editor.reload ? "Discard draft and review latest" : "Close"}>
    <Text>{editor.reload ? "Someone changed this request. Review the latest terms before editing." : "This request is no longer available."}</Text>
    <Text>{draft.title} · Draft quantity {draft.quantity}</Text>
  </EditorModal>;
  if (locked) return <EditorModal onCancel={close} onDelete={canManageProtectedFields && !locked.receipts?.length ? deletePurchase : undefined}
    onSave={editor.canTrack ? save : close} saveLabel={editor.canTrack ? "Save shipping" : "Done"} title={locked.title} visible={visible}>
    {error && <Text>{error}</Text>}
    <Text>{locked.approvalStatus} · {locked.orderStatus}</Text>
    <Text>Procurement task · {editor.linkedTaskTitle}</Text>
    <Text>Quantity · {locked.quantity ?? "Not listed"}</Text>
    <Text>Receipt destination · {editor.receivesParts ? "Individual parts" : locked.materialId ? editor.materialName ?? "Unavailable material" : "No stock update"}</Text>
    {editor.canTrack ? <>
      <ModalField label="Expected delivery" placeholder="YYYY-MM-DD" value={draft.expectedDeliveryDate} onChangeText={expectedDeliveryDate => updateDraft({ expectedDeliveryDate })} />
      <ModalField label="Tracking number" placeholder="Carrier reference" value={draft.trackingNumber} onChangeText={trackingNumber => updateDraft({ trackingNumber })} />
      <ModalField label="Tracking URL" placeholder="https://" keyboardType="url" value={draft.trackingUrl} onChangeText={trackingUrl => updateDraft({ trackingUrl })} />
    </> : <>
      {locked.expectedDeliveryDate && <Text>Expected delivery · {locked.expectedDeliveryDate}</Text>}
      {locked.trackingNumber && <Text selectable>Tracking · {locked.trackingNumber}</Text>}
      {locked.trackingUrl && <Text selectable>{locked.trackingUrl}</Text>}
    </>}
  </EditorModal>;
  return <EditorModal onCancel={close} onDelete={id && canManageProtectedFields ? deletePurchase : undefined} onSave={save} saveLabel={id ? "Update commercial record" : "Create commercial record"} title={id ? "Edit purchase" : "Add purchase"} visible={visible}>
    {error ? <Callout body={error} title="Purchase needs attention" responsiveStyles={appResponsiveStyles} /> : null}
    {id ? <>
      <Text>Kind: {draft.kind === "cots-goods" ? "COTS goods" : "Manufacturing service"}</Text>
      <Text>Procurement Task: {editor.linkedTaskTitle}</Text>
    </> : <>
      <DropdownField label="Kind" onChange={(kind) => {
        if (kind !== draft.kind) updateDraft({ kind: kind as typeof draft.kind, taskId: "", materialId: "" });
      }} options={[{ id: "cots-goods", name: "COTS goods" }, { id: "manufacturing-service", name: "Outsourced manufacturing service" }]} value={draft.kind} />
      <DropdownField label="Procurement Task" onChange={(taskId) => updateDraft({ taskId })} options={taskOptions} placeholder={taskOptions.length ? "Select Task" : "No eligible tasks"} value={draft.taskId} />
    </>}
    <ModalField label="Item" onChangeText={(title) => updateDraft({ title })} placeholder="Item or service" value={draft.title} />
    {editor.receivesParts ? <Text>Receipts add individual parts.</Text> : draft.kind === "cots-goods" &&
      <DropdownField clearLabel="No stock update" label="Receive into material stock" onChange={(materialId) => updateDraft({ materialId })} options={materialOptions} placeholder="Select material" value={draft.materialId} />}
    <DropdownField clearLabel="No vendor quote" label="Quoted vendor" onChange={editor.selectVendor} options={vendorOptions} placeholder="Select vendor" value={draft.vendorId} />
    <ModalField label={editor.wholeQuantity ? "Quantity (whole units, minimum 1)" : "Quantity (minimum 1)"} keyboardType={editor.wholeQuantity ? "number-pad" : "decimal-pad"} onChangeText={(quantity) => updateDraft({ quantity })} placeholder="1" value={draft.quantity} />
    <ModalField label="Quote amount" keyboardType="decimal-pad" onChangeText={(amount) => updateDraft({ amount })} placeholder="0.00" value={draft.amount} />
  </EditorModal>;
}
