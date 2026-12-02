import { randomUUID } from "expo-crypto";
import { useEditorDraft } from "./useEditorDraft";
import type { Material, PurchaseItem, Task, Vendor } from "../../types/domain";
import type { MaterialRollup } from "../../ui/types";

type Draft = { title: string; taskId: string; kind: "cots-goods" | "manufacturing-service"; quantity: string; vendorId: string; amount: string; materialId: string };
function buildDraft(seed?: PurchaseItem): Draft {
  const quote = seed?.quotes.find((item) => item.id === seed.selectedQuoteId);
  return { title: seed?.title ?? "", taskId: seed?.taskId ?? "", kind: seed?.kind ?? "cots-goods", quantity: String(seed?.quantity ?? 1), vendorId: quote?.vendorId ?? "", amount: quote?.amount ? String(quote.amount.amount) : "", materialId: seed?.materialId ?? "" };
}
type Inputs = { tasks: Task[]; materials: Material[]; vendors: Vendor[]; purchaseItems: PurchaseItem[]; canMentorApprove: boolean; mutate: (path: string, init: RequestInit) => Promise<boolean> };
export function usePurchaseEditor({ tasks, materials, vendors, purchaseItems, canMentorApprove, mutate }: Inputs) {
  const { view: editor, open: openDraft, setError, complete } = useEditorDraft(buildDraft);
  const open = (seed?: PurchaseItem) => openDraft(buildDraft(seed), seed?.id ?? null);
  const restock = (row: MaterialRollup) => openDraft({ ...buildDraft(), title: `Restock ${row.name}`, materialId: row.id, quantity: row.suggestedOrderQuantity === null ? "" : String(Math.max(1, row.suggestedOrderQuantity)) });
  const existing = purchaseItems.find((item) => item.id === editor.id);
  const previousQuote = existing?.quotes.find((quote) => quote.id === existing.selectedQuoteId);
  const quoteForVendor = (vendorId: string) => previousQuote?.vendorId === vendorId ? previousQuote : existing?.quotes.find((quote) => quote.vendorId === vendorId);
  const selectVendor = (vendorId: string) => {
    if (vendorId === editor.draft.vendorId) return;
    const quote = quoteForVendor(vendorId);
    editor.updateDraft({ vendorId, amount: quote?.amount ? String(quote.amount.amount) : "" });
  };
  const save = async () => {
    const quantity = Number(editor.draft.quantity);
    const amount = editor.draft.amount.trim() ? Number(editor.draft.amount) : null;
    if (!tasks.some((task) => task.id === editor.draft.taskId) || !editor.draft.title.trim() || !Number.isFinite(quantity) || quantity <= 0 || (amount !== null && (!Number.isFinite(amount) || amount < 0))) {
      setError("Choose the procurement task and enter a title, positive quantity, and valid quote amount."); return;
    }
    if (editor.draft.vendorId && !vendors.some((vendor) => vendor.id === editor.draft.vendorId)) { setError("Choose a known vendor."); return; }
    if (editor.draft.materialId && !materials.some((material) => material.id === editor.draft.materialId)) { setError("Choose a known material."); return; }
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
    const payload = { taskId: editor.draft.taskId, kind: editor.draft.kind, materialId: editor.draft.materialId || null, title: editor.draft.title.trim(), quantity,
      ...(quoteChanged ? { quotes: updatedQuotes, selectedQuoteId: quoteId } : {}),
      ...(editor.id ? {} : { partDefinitionId: null, approvalStatus: "pending", approvedById: null, approvedAt: null, purchaseOrderNumber: null, orderStatus: "not-ordered", finalCost: null, expectedDeliveryDate: null, trackingNumber: null, trackingUrl: null, orderedAt: null, deliveredAt: null }),
    };
    const ok = await mutate(editor.id ? `/api/purchases/${editor.id}` : "/api/purchases", { method: editor.id ? "PATCH" : "POST", body: JSON.stringify(payload) });
    complete(ok, "Could not confirm the purchase item was saved. Your draft is still here.");
  };
  const deletePurchase = async () => { if (!editor.id || !canMentorApprove) return; const ok = await mutate(`/api/purchases/${editor.id}`, { method: "DELETE" }); complete(ok, "Could not confirm the purchase item was deleted."); };
  return { ...editor, open, restock, selectVendor, save, deletePurchase, canManageProtectedFields: canMentorApprove, taskOptions: tasks.map((task) => ({ id: task.id, name: task.title })), vendorOptions: vendors.map((vendor) => ({ id: vendor.id, name: vendor.name })), materialOptions: materials.map((material) => ({ id: material.id, name: material.name })) };
}
