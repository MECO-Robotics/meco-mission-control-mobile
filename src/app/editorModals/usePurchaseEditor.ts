import { isValidDateInput } from "../appModel";
import { isCountable } from "../../screens/inventory/purchaseQuantities";
import { randomUUID } from "expo-crypto";
import { useEditorDraft } from "./useEditorDraft";
import type { Material, Project, PurchaseItem, Task, Vendor, WorkType } from "../../types/domain";
import type { MaterialRollup } from "../../ui/types";

type Shipping = Pick<PurchaseItem, "trackingNumber" | "trackingUrl" | "expectedDeliveryDate">;
type Draft = { original?: PurchaseItem; trackingNumber: string; trackingUrl: string; expectedDeliveryDate: string; title: string; taskId: string; kind: "cots-goods" | "manufacturing-service"; quantity: string; vendorId: string; amount: string; materialId: string };
function buildDraft(seed?: PurchaseItem): Draft {
  const quote = seed?.quotes.find((item) => item.id === seed.selectedQuoteId);
  return { original: seed, trackingNumber: seed?.trackingNumber ?? "", trackingUrl: seed?.trackingUrl ?? "", expectedDeliveryDate: seed?.expectedDeliveryDate ?? "",
    title: seed?.title ?? "", taskId: seed?.taskId ?? "", kind: seed?.kind ?? "cots-goods", quantity: String(seed?.quantity ?? 1), vendorId: quote?.vendorId ?? "", amount: quote?.amount ? String(quote.amount.amount) : "", materialId: seed?.materialId ?? "" };
}
type Inputs = { tasks: Task[]; projects: Project[]; workTypes: WorkType[]; materials: Material[]; vendors: Vendor[]; purchaseItems: PurchaseItem[]; canMentorApprove: boolean; mutate: (path: string, init: RequestInit) => Promise<boolean> };
export function usePurchaseEditor({ tasks, projects, workTypes, materials, vendors, purchaseItems, canMentorApprove, mutate }: Inputs) {
  const { view: editor, open: openDraft, setError, complete } = useEditorDraft(buildDraft);
  const open = (seed?: PurchaseItem) => {
    if (!seed?.sourceReference) openDraft(buildDraft(seed), seed?.id ?? null);
  };
  const restock = (row: MaterialRollup) => {
    const preferred = materials.find(material => material.id === row.id)?.preferredVendorId;
    const vendor = vendors.find(item => !item.isArchived && item.id === preferred);
    openDraft({ ...buildDraft(), title: `Restock ${row.name}`, materialId: row.id,
      vendorId: vendor?.id ?? "", quantity: row.suggestedOrderQuantity ? String(row.suggestedOrderQuantity) : "" });
  };
  const existing = purchaseItems.find((item) => item.id === editor.id);
  const eligibleTasks = tasks.filter((task) => {
    if (editor.draft.kind === "cots-goods") return !task.manufacturingDetails;
    const workType = workTypes.find((candidate) => candidate.id === task.workTypeId);
    return task.manufacturingDetails?.fulfillmentSource === "outsourced" &&
      workType?.projectType === "robot" && workType.code === "manufacturing" &&
      projects.some((project) => project.id === task.projectId && project.projectType === "robot");
  });
  const material = materials.find(row => row.id === editor.draft.materialId);
  const receivesParts = editor.draft.kind !== "manufacturing-service" && Boolean(existing?.partDefinitionId);
  const wholeQuantity = receivesParts || isCountable(material);
  const locked = existing && (existing.approvalStatus !== "pending" || existing.orderStatus !== "not-ordered" || existing.receipts?.length) ? existing : null;
  const original = editor.draft.original;
  const needsReview = !!editor.id && (!existing || (original?.approvalStatus === "pending" &&
    original.orderStatus === "not-ordered" && JSON.stringify(original) !== JSON.stringify(existing)));
  const canTrack = canMentorApprove && locked?.approvalStatus === "approved" && locked.orderStatus !== "cancelled";
  const previousQuote = existing?.quotes.find((quote) => quote.id === existing.selectedQuoteId);
  const quoteForVendor = (vendorId: string) => previousQuote?.vendorId === vendorId ? previousQuote : existing?.quotes.find((quote) => quote.vendorId === vendorId);
  const selectVendor = (vendorId: string) => {
    if (vendorId === editor.draft.vendorId) return;
    const quote = quoteForVendor(vendorId);
    editor.updateDraft({ vendorId, amount: quote?.amount ? String(quote.amount.amount) : "" });
  };
  const save = async () => {
    if (needsReview) return;
    if (locked) {
      if (!canTrack) return;
      const changes: Partial<Shipping> = {};
      for (const key of ["trackingNumber", "trackingUrl", "expectedDeliveryDate"] as const) {
        const value = editor.draft[key].trim() || null;
        if (value !== editor.draft.original?.[key] && value !== locked[key]) changes[key] = value;
      }
      if (changes.expectedDeliveryDate && !isValidDateInput(changes.expectedDeliveryDate)) {
        setError("Enter the delivery date as YYYY-MM-DD."); return;
      }
      if (changes.trackingUrl && !/^https?:\/\/\S+$/i.test(changes.trackingUrl)) {
        setError("Enter an HTTP or HTTPS tracking URL."); return;
      }
      if (!Object.keys(changes).length) { editor.close(); return; }
      const ok = await mutate("/api/purchases/" + encodeURIComponent(locked.id) + "/transition",
        { method: "POST", body: JSON.stringify(changes) });
      complete(ok, "Could not confirm shipping changes. Review the order and try again.");
      return;
    }
    const quantity = Number(editor.draft.quantity);
    const amount = editor.draft.amount.trim() ? Number(editor.draft.amount) : null;
    if (!eligibleTasks.some((task) => task.id === editor.draft.taskId)) { setError("Choose an eligible procurement task for this purchase kind."); return; }
    if (editor.draft.title.trim().length < 3) { setError("Enter an item name of at least 3 characters."); return; }
    if (!Number.isFinite(quantity) || quantity < 1) { setError("Enter a quantity of at least 1."); return; }
    if (wholeQuantity && !Number.isSafeInteger(quantity)) { setError("Enter a whole number of units."); return; }
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) { setError("Enter a nonnegative quote amount."); return; }
    if (editor.draft.vendorId && !vendors.some((vendor) => vendor.id === editor.draft.vendorId)) { setError("Choose a known vendor."); return; }
    if (editor.draft.materialId && !material) { setError("Choose a known material."); return; }
    const vendorId = editor.draft.vendorId;
    if (amount !== null && !vendorId) { setError("Choose the vendor for this quote amount."); return; }
    const vendorQuote = quoteForVendor(vendorId);
    const quoteId = vendorId ? vendorQuote?.id ?? randomUUID() : null;
    const quoteChanged = !existing || existing.selectedQuoteId !== quoteId || (previousQuote?.amount?.amount ?? null) !== amount;
    const nextQuote = quoteId ? {
      ...(vendorQuote ?? { id: quoteId, vendorId, reference: null, quotedAt: new Date().toISOString() }),
      amount: amount === null ? null : { amount, currency: vendorQuote?.amount ? vendorQuote.amount.currency : "USD" },
    } : null;
    const quotes = existing?.quotes ?? [];
    const updatedQuotes = !nextQuote ? quotes
      : vendorQuote ? quotes.map((quote) => quote.id === vendorQuote.id ? nextQuote : quote)
      : [...quotes, nextQuote];
    const payload = { ...(editor.id ? { expected: editor.draft.original } : { taskId: editor.draft.taskId, kind: editor.draft.kind }),
      materialId: editor.draft.materialId || null, title: editor.draft.title.trim(), quantity,
      ...(quoteChanged ? { quotes: updatedQuotes, selectedQuoteId: quoteId } : {}),
      ...(editor.id ? {} : { partDefinitionId: null, approvalStatus: "pending", approvedById: null, approvedAt: null, purchaseOrderNumber: null, orderStatus: "not-ordered", finalCost: null, expectedDeliveryDate: null, trackingNumber: null, trackingUrl: null, orderedAt: null, deliveredAt: null }),
    };
    const ok = await mutate(editor.id ? `/api/purchases/${editor.id}` : "/api/purchases", { method: editor.id ? "PATCH" : "POST", body: JSON.stringify(payload) });
    complete(ok, "Could not confirm the purchase item was saved. Your draft is still here.");
  };
  const deletePurchase = async () => { if (!editor.id || !canMentorApprove) return; const ok = await mutate(`/api/purchases/${editor.id}`, { method: "DELETE" }); complete(ok, "Could not confirm the purchase item was deleted."); };
  return {
    ...editor, open, restock, selectVendor, save, deletePurchase, wholeQuantity,
    needsReview, reload: existing ? () => open(existing) : null,
    receivesParts, locked, canTrack, materialName: material?.name,
    linkedTaskTitle: tasks.find((task) => task.id === editor.draft.taskId)?.title,
    canManageProtectedFields: canMentorApprove,
    taskOptions: eligibleTasks.map((task) => ({ id: task.id, name: task.title })),
    vendorOptions: vendors.map((vendor) => ({ id: vendor.id, name: vendor.name })),
    materialOptions: materials.map((material) => ({ id: material.id, name: material.name })),
  };
}
