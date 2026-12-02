import { useEffect, useMemo, useState } from "react";
import { Text } from "../../i18n";
import { DropdownField, EditorModal, ModalField } from "../../ui/ui";
import { ActionButton } from "../../ui/ActionButton";
import { stockMovementRetry, type StockMovement } from "../../services/stockMovementRetry";
import type { Material, MaterialTransaction } from "../../types/domain";
import type { AppScreenProps } from "../types";

type Props = Pick<AppScreenProps, "projects" | "tasks" | "mutate"> & { owner: string; transactions: MaterialTransaction[]; operationId: string; selectedMaterial: Material; onClose: () => void };

export function StockMovementEditor({ owner, transactions, operationId, selectedMaterial, projects, tasks, mutate, onClose }: Props) {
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
  const journal = useMemo(() => stockMovementRetry(owner, selectedMaterial.id), [owner, selectedMaterial.id]);
  const [previous, setPrevious] = useState<StockMovement | null>(null);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    let current = true;
    journal.read().then((saved) => { if (current) setPrevious(saved); }, () => { if (current) setStorageError(true); });
    return () => { current = false; };
  }, [journal]);
  const saveTransaction = async () => {
    let movement = previous;
    if (movement) {
      if ((await journal.read())?.operationId !== movement.operationId) {
        setPrevious(null);
        return;
      }
    } else {
      if (consumptionUnavailable) return;
      const parsedQuantity = Number(quantity);
      if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0 || !reason.trim()) {
        throw new Error("Enter a positive quantity and reason.");
      }
      const draft: StockMovement = {
        operationId, movementType, quantity: parsedQuantity, reason: reason.trim(),
        ...(movementType === "adjustment" ? { adjustmentDirection } : {}),
        ...(taskId ? { taskId } : {}),
        ...(projectId ? { projectId } : {}),
      };
      movement = await journal.reserve(draft);
      setPrevious(movement);
      if (movement.operationId !== operationId) return;
    }
    const submittedId = movement.operationId;
    const saved = await mutate<{ transaction: MaterialTransaction }>(`/api/materials/${selectedMaterial.id}/transactions`, {
      method: "POST", body: JSON.stringify(movement),
    }, (result) => {
      if (result?.transaction?.materialId !== selectedMaterial.id || result.transaction.operationId !== submittedId) {
        throw new Error("The server did not confirm this stock movement.");
      }
    });
    if (!saved) throw new Error("Stock movement is unconfirmed.");
    await journal.remove(submittedId);
    onClose();
  };
  const discardRetry = async () => {
    if (!previous) return;
    try {
      await journal.remove(previous.operationId);
      onClose();
    } catch { setStorageError(true); }
  };

  return (
    <EditorModal
      onCancel={onClose}
      onSave={saveTransaction}
      saveLabel={previous ? "Confirm previous movement" : isToolsView ? "Record adjustment" : "Record movement"}
      title={`${isToolsView ? "Tool adjustment" : "Stock movement"} · ${selectedMaterial.name}`}
      visible
    >
      {storageError && <Text accessibilityRole="alert">Stock recovery storage is unavailable. Check the movement history before retrying.</Text>}
      {previous ? <>
        <Text accessibilityRole="alert">{transactions.some((item) => item.materialId === selectedMaterial.id && item.operationId === previous.operationId)
          ? "Your previous movement is in the ledger." : "Your previous movement is unconfirmed. Retry it to confirm the balance."}</Text>
        <Text>{previous.movementType} · {previous.quantity} {selectedMaterial.unit} · {previous.reason}</Text>
        <ActionButton variant="quick" responsiveStyles={{}} onPress={() => void discardRetry()}>Clear retry and keep ledger unchanged</ActionButton>
      </> : <>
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
      </>}
    </EditorModal>
  );
}
