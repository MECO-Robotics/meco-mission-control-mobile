import type { PurchaseItem } from "../../types/domain";

export function normalizeQuantity(value: number) {
  return Math.round(value * 1e12) / 1e12;
}

export function purchaseQuantities(item: PurchaseItem) {
  const received = normalizeQuantity((item.receipts ?? []).reduce((sum, receipt) => sum + receipt.quantity, 0));
  const remaining = item.quantity === null ? null : normalizeQuantity(Math.max(0, item.quantity - received));
  return { received, remaining };
}
