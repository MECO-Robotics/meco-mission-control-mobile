import { receiptPreview } from "../inventory/purchaseQuantities";
import { usePurchaseEditor } from "../../app/editorModals/usePurchaseEditor";
import { act, fireEvent, render, renderHook } from "@testing-library/react-native";
import * as responsive from "../../ui/responsive";
import { createElement } from "react";
import type { PurchaseItem } from "../../types/domain";
import type { AppScreenProps } from "../types";
import { useMaterialsBrowse } from "../inventory/useMaterialsBrowse";
import { usePurchaseBrowse } from "../inventory/usePurchaseBrowse";
import { HomeScreen } from "../dashboard/HomeScreen";
import { InventoryPurchasesScreen } from "../inventory/InventoryPurchasesScreen";

const basePurchase: PurchaseItem = {
  id: "purchase-1", taskId: "task-1", kind: "cots-goods", partDefinitionId: null, materialId: null,
  title: "Drive motors", quantity: 4, quotes: [], selectedQuoteId: null, approvalStatus: "approved",
  approvedById: "mentor-1", approvedAt: "2026-10-01", purchaseOrderNumber: "PO-42", orderStatus: "delivered",
  finalCost: { amount: 120, currency: "USD" }, expectedDeliveryDate: null, trackingNumber: null,
  trackingUrl: null, orderedAt: "2026-10-02", deliveredAt: "2026-10-10",
};

function screen(item: PurchaseItem, canMentorApprove: boolean, extra: PurchaseItem[] = []) {
  function Purchasing() {
    const purchaseBrowse = usePurchaseBrowse({ items: [item, ...extra], tasksById: {}, vendorsById: { vendor: { id: "vendor", name: "Motor Supply", website: null, isArchived: false } } });
    return createElement(InventoryPurchasesScreen, {
      purchaseBrowse, appResponsiveStyles: {}, approvePurchaseItem: jest.fn(), canMentorApprove, editTagStyle: {}, taskById: {},
      openCreatePurchaseEditor: jest.fn(), openEditPurchaseEditor: jest.fn(), themeColors: { surface: "white", border: "gray", ink: "black" },
      transitionPurchaseItem: jest.fn(),
    } as unknown as AppScreenProps);
  }
  return render(createElement(Purchasing));
}

test("mentors can approve, order and locate a purchase by PO or tracking number", async () => {
  const item = { ...basePurchase, orderStatus: "not-ordered", approvalStatus: "pending" } as const;
  const long = { id: "mat-socket-1032", name: "10-32 x 2 in socket head screw", unit: "each", onHandQuantity: 68,
    category: "hardware", reorderPoint: 25, location: "Fastener drawers", preferredVendorId: null, notes: "" } as const;
  const stockOrder = { ...basePurchase, materialId: long.id, quantity: 50 };
  const restock = renderHook(() => useMaterialsBrowse({
    materials: [{ ...long, reorderPoint: 70.5 }], purchaseItems: [{ ...stockOrder, kind: "manufacturing-service" }, { ...stockOrder, sourceReference: "Archive" }],
  }));
  expect(restock.result.current.rows[0].suggestedOrderQuantity).toBe(3);
  const uncertain = renderHook(() => useMaterialsBrowse({
    materials: [{ ...long, reorderPoint: 150 }], purchaseItems: [stockOrder, { ...stockOrder, id: "unknown", quantity: null }],
  }));
  expect(uncertain.result.current.rows[0]).toMatchObject({ openPurchaseCount: 2, openPurchaseQuantity: null, suggestedOrderQuantity: null });
  const pack = receiptPreview(stockOrder, long, "1", "25");
  expect(pack).toMatchObject({ quantity: 25, after: 93, outstanding: 25, valid: true });
  expect(pack).toEqual(receiptPreview(stockOrder, long, "25", null));
  expect(receiptPreview(stockOrder, { ...long, id: "mat-button-1032" }, "1", "25").valid).toBe(false);
  expect(receiptPreview(stockOrder, long, "3", "25").valid).toBe(false);
  expect(receiptPreview(stockOrder, long, "1.5", "25").valid).toBe(false);
  expect(receiptPreview(stockOrder, long, "0.5", null).valid).toBe(false);
  expect(receiptPreview(stockOrder, { ...long, unit: "m" }, "0.5", null).valid).toBe(true);
  const partial = { ...stockOrder, receipts: [{ id: "receipt", quantity: 25, location: long.location, receivedAt: null, partInstanceIds: [] }] };
  const ship = jest.fn().mockResolvedValue(true);
  const { result, rerender } = renderHook((order: PurchaseItem) => usePurchaseEditor({
    purchaseItems: [order], materials: [{ ...long, preferredVendorId: "preferred" }], vendors: [{ id: "preferred", name: "Preferred", website: null, isArchived: false }], tasks: [], projects: [], workTypes: [], canMentorApprove: true, mutate: ship,
  }), { initialProps: partial as PurchaseItem });
  act(() => result.current.restock(uncertain.result.current.rows[0]));
  expect(result.current.draft).toMatchObject({ quantity: "", vendorId: "preferred", amount: "" });
  act(() => result.current.open(partial));
  expect(result.current.locked).toBe(partial);
  expect(result.current.materialName).toBe(long.name);
  expect(result.current.wholeQuantity).toBe(true);
  rerender({ ...partial, expectedDeliveryDate: "2026-05-01" });
  act(() => result.current.updateDraft({ trackingNumber: "BOX-901" }));
  await act(async () => { await result.current.save(); });
  expect(ship).toHaveBeenCalledWith("/api/purchases/" + partial.id + "/transition", {
    method: "POST", body: JSON.stringify({ trackingNumber: "BOX-901" }),
  });
  rerender(item);
  act(() => result.current.open(item));
  rerender({ ...item, quantity: 27 });
  expect(result.current.needsReview).toBe(true);
  await act(async () => { await result.current.save(); });
  expect(ship).toHaveBeenCalledTimes(1);
  act(() => result.current.reload?.());
  expect(result.current.needsReview).toBe(false);
  expect(result.current.draft.quantity).toBe("27");
  const phone = responsive.getResponsiveMetrics(390);
  const metrics = jest.spyOn(responsive, "getResponsiveMetrics").mockReturnValue(phone);
  const unquoted = screen(item, true);
  expect(unquoted.queryByText("Approve")).toBeNull();
  expect(unquoted.queryByText("Mark ordered")).toBeNull();
  const quoted = { ...item, quotes: [{ id: "q", vendorId: "vendor", amount: null, quotedAt: null, reference: null }], selectedQuoteId: "q" };
  const historical = screen({ ...quoted, sourceReference: "Season history" }, true);
  expect(historical.getByText("Approve")).toBeTruthy();
  const historicalOrder = screen({ ...quoted, approvalStatus: "approved", sourceReference: "Season history" }, true);
  expect(historicalOrder.getByText("Mark ordered")).toBeTruthy();
  const openEditPurchaseEditor = jest.fn();
  const mutate = jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const day = "2020-03-08";
  const meeting = { id: "shop", date: day, title: "Shop", seasonId: "season", startAt: day + "T16:00:00", endAt: day + "T18:00:00" };
  const rollCall = (hours: number, includeSam = true) => createElement(HomeScreen, {
    appResponsiveStyles: {}, tasks: [], taskById: {}, canMentorApprove: true, mutate,
    meetings: [meeting, { ...meeting, id: "other" }],
    seasons: [{ id: "season", startDate: day, endDate: day }],
    attendanceRecords: [{ memberId: "sam", date: day, totalHours: hours }],
    members: [{ id: "sam", name: "Sam", seasonId: "season" }, { id: "ash", name: "Ash", seasonId: "season" }].filter(member => includeSam || member.id !== "sam"),
    purchaseItems: [quoted, { ...basePurchase, id: "older", title: "Old motors" }], openEditPurchaseEditor,
  } as unknown as AppScreenProps);
  const home = render(rollCall(1));
  expect(home.queryByText("Old motors")).toBeNull();
  fireEvent.press(home.getByText(quoted.title));
  expect(openEditPurchaseEditor).toHaveBeenCalledWith(quoted);
  fireEvent.press(home.getByText("Record attendance"));
  fireEvent.press(home.getByRole("checkbox", { name: "Ash" }));
  fireEvent.press(home.getByRole("checkbox", { name: /Sam/ }));
  expect(home.getByLabelText("Daily hours for Sam").props.value).toBe("1");
  expect(home.getByLabelText("Daily hours for Ash").props.value).toBe("2");
  fireEvent.changeText(home.getByLabelText("Default hours for new entries"), "2.5");
  expect(home.getByLabelText("Daily hours for Sam").props.value).toBe("1");
  expect(home.getByLabelText("Daily hours for Ash").props.value).toBe("2.5");
  fireEvent.changeText(home.getByLabelText("Daily hours for Ash"), "2");
  fireEvent.changeText(home.getByLabelText("Default hours for new entries"), "3");
  fireEvent.changeText(home.getByLabelText("Daily hours for Sam"), "3");
  const confirm = () => act(async () => { fireEvent.press(home.getByText("Save daily totals (2)")); });
  await confirm();
  expect(mutate.mock.calls[0][0]).toBe("/api/meetings/shop/attendance");
  expect(JSON.parse(mutate.mock.calls[0][1].body)).toMatchObject({ date: day, entries: [
    { memberId: "ash", previousHours: null, totalHours: 2 }, { memberId: "sam", previousHours: 1, totalHours: 3 },
  ] });
  home.rerender(rollCall(1, false));
  fireEvent.press(home.getByText("Remove unavailable attendees (1)"));
  expect(home.getByLabelText("Daily hours for Ash").props.value).toBe("2");
  home.rerender(rollCall(1));
  fireEvent.press(home.getByRole("checkbox", { name: /Sam/ }));
  home.rerender(rollCall(2));
  expect(home.getByText(/Sam · Deselect/)).toBeTruthy();
  await act(async () => { fireEvent.press(home.getByText("Save daily totals (1)")); });
  expect(mutate).toHaveBeenCalledTimes(1);
  fireEvent.press(home.getByRole("checkbox", { name: /Sam/ }));
  fireEvent.press(home.getByRole("checkbox", { name: /Sam/ }));
  expect(home.getByLabelText("Daily hours for Sam").props.value).toBe("2");
  await act(async () => { fireEvent.press(home.getByText("Save daily totals (1)")); });
  expect(JSON.parse(mutate.mock.calls[1][1].body).entries).toEqual([{ memberId: "ash", previousHours: null, totalHours: 2 }]);
  expect(mutate).toHaveBeenCalledTimes(2);
  expect(home.queryByText("Save daily totals (1)")).toBeNull();

  const pending = screen(quoted, true);
  expect(pending.getByText("Approve")).toBeTruthy();
  expect(pending.queryByText("Mark ordered")).toBeNull();
  const approved = screen({ ...quoted, approvalStatus: "approved" }, true);
  expect(approved.queryByText("Approve")).toBeNull();
  expect(approved.getByText("Mark ordered")).toBeTruthy();
  expect(pending.getByText(/Qty 4 · Motor Supply/)).toBeTruthy();
  const phoneOrder = screen({ ...basePurchase, trackingNumber: "BOX-901" }, true);
  expect(phoneOrder.getByText("Received 0 of 4 · PO-42")).toBeTruthy();
  expect(phoneOrder.getByText("Receive 4")).toBeTruthy();
  expect(phoneOrder.queryByText("Tracking BOX-901")).toBeNull();
  fireEvent.press(phoneOrder.getByText("Details"));
  expect(phoneOrder.getByText("Tracking BOX-901")).toBeTruthy();
  fireEvent.press(phoneOrder.getByText("Hide"));
  expect(phoneOrder.queryByText("Tracking BOX-901")).toBeNull();
  metrics.mockRestore();
  const spares: PurchaseItem[] = Array.from({ length: 30 }, (_, index) => ({
    ...basePurchase, id: `spare-${index}`, title: `Spare motor ${index}`, orderStatus: "shipped", purchaseOrderNumber: null,
  }));
  const delivered = screen({ ...basePurchase, quotes: quoted.quotes, selectedQuoteId: "q", trackingNumber: "BOX-901" }, true, spares);
  expect(delivered.getByText("Page 1 of 2 · 31 purchases")).toBeTruthy();
  expect(delivered.queryByText("Spare motor 9")).toBeNull();
  fireEvent.press(delivered.getByText("Next page"));
  expect(delivered.getByText("Spare motor 9")).toBeTruthy();
  expect(delivered.queryByText("Tracking BOX-901")).toBeNull();
  fireEvent.press(delivered.getByText("Previous page"));
  expect(delivered.getByText("Vendor Motor Supply | Purchase order PO-42")).toBeTruthy();
  expect(delivered.getByText("Tracking BOX-901")).toBeTruthy();
  fireEvent.press(delivered.getByText("Filters"));
  fireEvent.press(delivered.getByText("Delivered"));
  const search = delivered.getByLabelText(/PO or tracking number/);
  fireEvent.changeText(search, " po-42 ");
  expect(delivered.getByText("Show results (1)")).toBeTruthy();
  fireEvent.changeText(search, "box-901");
  expect(delivered.getByText("Show results (1)")).toBeTruthy();
  fireEvent.press(delivered.getByText("Shipped"));
  fireEvent.press(delivered.getByText("Show results (0)"));
  expect(delivered.queryByText(basePurchase.title)).toBeNull();
  fireEvent.press(delivered.getByRole("button", { name: "Reset filters" }));
  expect(delivered.getByText(basePurchase.title)).toBeTruthy();
  fireEvent.press(delivered.getByText("Filters"));
  expect(delivered.getByLabelText(/PO or tracking number/).props.value).toBe("");
  fireEvent.changeText(delivered.getByLabelText(/PO or tracking number/), "unknown");
  expect(delivered.getByText("Show results (0)")).toBeTruthy();
  fireEvent.press(delivered.getByRole("button", { name: "Reset filters" }));
  expect(delivered.getByText("Show results (31)")).toBeTruthy();
});
