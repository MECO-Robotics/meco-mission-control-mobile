import { render } from "@testing-library/react-native";
import { createElement } from "react";
import type { PurchaseItem } from "../../types/domain";
import type { AppScreenProps } from "../types";
import { InventoryPurchasesScreen } from "../inventory/InventoryPurchasesScreen";

const basePurchase: PurchaseItem = {
  id: "purchase-1", taskId: "task-1", kind: "cots-goods", partDefinitionId: null, materialId: null,
  title: "Drive motors", quantity: 4, quotes: [], selectedQuoteId: null, approvalStatus: "approved",
  approvedById: "mentor-1", approvedAt: "2026-10-01", purchaseOrderNumber: "PO-42", orderStatus: "delivered",
  finalCost: { amount: 120, currency: "USD" }, expectedDeliveryDate: null, trackingNumber: null,
  trackingUrl: null, orderedAt: "2026-10-02", deliveredAt: "2026-10-10",
};

function screen(item: PurchaseItem, canMentorApprove: boolean) {
  return render(createElement(InventoryPurchasesScreen, ({
    purchaseBrowse: { filters: { search: "", orderStatus: "all", vendorId: "all", approval: "all" }, updateFilters: jest.fn(), rows: [item], vendorOptions: [] },
    appResponsiveStyles: {}, approvePurchaseItem: jest.fn(), canMentorApprove, editTagStyle: {}, taskById: {},
    openCreatePurchaseEditor: jest.fn(), openEditPurchaseEditor: jest.fn(), themeColors: { surface: "white", border: "gray", ink: "black" },
    transitionPurchaseItem: jest.fn(),
  } as unknown) as AppScreenProps));
}

test("mentors can approve a quoted purchase and can order it after approval", () => {
  const item = { ...basePurchase, orderStatus: "not-ordered", approvalStatus: "pending" } as const;
  const unquoted = screen(item, true);
  expect(unquoted.queryByText("Approve")).toBeNull();
  expect(unquoted.queryByText("Mark ordered")).toBeNull();
  const quoted = { ...item, quotes: [{ id: "q", vendorId: "vendor", amount: null, quotedAt: null, reference: null }], selectedQuoteId: "q" };
  const historical = screen({ ...quoted, sourceReference: "Season history" }, true);
  expect(historical.getByText("Approve")).toBeTruthy();
  const historicalOrder = screen({ ...quoted, approvalStatus: "approved", sourceReference: "Season history" }, true);
  expect(historicalOrder.getByText("Mark ordered")).toBeTruthy();
  const pending = screen(quoted, true);
  expect(pending.getByText("Approve")).toBeTruthy();
  expect(pending.queryByText("Mark ordered")).toBeNull();
  const approved = screen({ ...quoted, approvalStatus: "approved" }, true);
  expect(approved.queryByText("Approve")).toBeNull();
  expect(approved.getByText("Mark ordered")).toBeTruthy();
});
