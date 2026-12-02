import { useState } from "react";
import { Text } from "../../i18n";
import { DropdownField, EditorModal, ModalField } from "../../ui/ui";
import type { Material } from "../../types/domain";
import type { AppScreenProps } from "../types";

type Props = Pick<AppScreenProps, "projects" | "tasks" | "mutate"> & { operationId: string; selectedMaterial: Material; onClose: () => void };

export function StockMovementEditor({ operationId, selectedMaterial, projects, tasks, mutate, onClose }: Props) {
  const isToolsView = selectedMaterial.category === "tool";
  const [movementType, setMovementType] = useState<"receipt" | "consumption" | "adjustment">(
    isToolsView ? "adjustment" : selectedMaterial.onHandQuantity === null ? "receipt" : "consumption",
  );
  const [adjustmentDirection, setAdjustmentDirection] = useState<"increase" | "decrease">("increase");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [taskId, setTaskId] = useState("");
  const [projectId, setProjectId] = useState("");
  const consumptionUnavailable = movementType === "consumption" && selectedMaterial.onHandQuantity === null;
  const saveTransaction = async () => {
    if (consumptionUnavailable) return;
    const parsedQuantity = Number(quantity);
    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0 || !reason.trim()) {
      throw new Error("Enter a positive quantity and reason.");
    }
    const saved = await mutate(`/api/materials/${selectedMaterial.id}/transactions`, {
      method: "POST",
      body: JSON.stringify({
        operationId,
        movementType,
        quantity: parsedQuantity,
        ...(movementType === "adjustment" ? { adjustmentDirection } : {}),
        reason: reason.trim(),
        ...(taskId ? { taskId } : {}),
        ...(projectId ? { projectId } : {}),
      }),
    });
    if (!saved) throw new Error("Stock movement was not saved.");
    onClose();
  };

  return (
    <EditorModal
      onCancel={onClose}
      onSave={saveTransaction}
      saveLabel={isToolsView ? "Record adjustment" : "Record movement"}
      title={`${isToolsView ? "Tool adjustment" : "Stock movement"} · ${selectedMaterial.name}`}
      visible
    >
      <DropdownField label="Movement" onChange={(value) => setMovementType(value as typeof movementType)} options={[
        ...(!isToolsView ? [{ id: "receipt", name: "Receipt" }, { id: "consumption", name: "Consumption" }] : []),
        { id: "adjustment", name: "Adjustment" },
      ].filter((option) => option.id !== "consumption" || selectedMaterial.onHandQuantity !== null)} value={movementType} />
      {consumptionUnavailable && <Text accessibilityRole="alert">The stock count is now unknown. Choose a receipt or adjustment before saving.</Text>}
      {movementType === "adjustment" ? <DropdownField label="Adjustment direction" onChange={(value) => setAdjustmentDirection(value as typeof adjustmentDirection)} options={[
        { id: "increase", name: "Increase stock" },
        { id: "decrease", name: "Decrease stock" },
      ]} value={adjustmentDirection} /> : null}
      <ModalField keyboardType="decimal-pad" label={`Quantity (${selectedMaterial.unit ?? "units"})`} onChangeText={setQuantity} placeholder="0" value={quantity} />
      <ModalField label="Reason" multiline onChangeText={setReason} placeholder="Why is stock changing?" value={reason} />
      <DropdownField clearLabel="No linked task" label="Task (optional)" onChange={setTaskId} options={tasks.map((task) => ({ id: task.id, name: task.title }))} value={taskId} />
      <DropdownField clearLabel="No linked project" label="Project (optional)" onChange={setProjectId} options={projects.map((project) => ({ id: project.id, name: project.name }))} value={projectId} />
    </EditorModal>
  );
}
