import type { Material, PurchaseItem } from "../../types/domain";

export function isCountable(material?: Material) {
  return /^(each|ea|pcs?|pieces?|units?|kits?|packs?|sets?|boxes|box|cases?)$/i.test(material?.unit.trim() ?? "");
}

export function normalizeQuantity(value: number) {
  return Math.round(value * 1e12) / 1e12;
}

export function purchaseQuantities(item: PurchaseItem) {
  const received = normalizeQuantity((item.receipts ?? []).reduce((sum, receipt) => sum + receipt.quantity, 0));
  const remaining = item.quantity === null ? null : normalizeQuantity(Math.max(0, item.quantity - received));
  return { received, remaining };
}

export function receiptPreview(item: PurchaseItem, material: Material | undefined, count: string, packSize: string | null) {
  const stock = item.kind !== "manufacturing-service" && !item.partDefinitionId && material?.id === item.materialId ? material : undefined;
  const { remaining } = purchaseQuantities(item);
  const amount = Number(count.replace(",", "."));
  const size = Number(packSize);
  const quantity = packSize === null ? amount
    : stock && Number.isSafeInteger(amount) && amount > 0 && Number.isSafeInteger(size) && size > 0 ? amount * size : NaN;
  const discrete = item.kind !== "manufacturing-service" && (!!item.partDefinitionId || isCountable(stock));
  const valid = remaining !== null && Number.isFinite(quantity) && quantity > 0 && quantity <= Math.min(remaining, 1000) &&
    normalizeQuantity(quantity) === quantity && (!discrete || Number.isInteger(quantity));
  return {
    stock, quantity, valid, remaining, discrete,
    after: valid && stock?.onHandQuantity != null ? normalizeQuantity(stock.onHandQuantity + quantity) : null,
    outstanding: valid ? normalizeQuantity(remaining - quantity) : null,
  };
}
