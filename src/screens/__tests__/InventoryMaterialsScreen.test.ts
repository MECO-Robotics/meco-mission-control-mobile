import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { createElement } from "react";
import { randomUUID } from "expo-crypto";
import type { Material, MaterialTransaction } from "../../types/domain";
import type { AppScreenProps } from "../types";
import { InventoryMaterialsScreen } from "../inventory/InventoryMaterialsScreen";

jest.mock("expo-crypto", () => ({ randomUUID: jest.fn(() => "operation-1") }));

const material: Material = {
  id: "steel", name: "Steel", category: "metal", unit: "sheet", onHandQuantity: 5,
  reorderPoint: 2, location: "Rack A", preferredVendorId: null, notes: "",
};
const transaction: MaterialTransaction = {
  id: "tx-1", operationId: "purchase-1", materialId: "steel", movementType: "receipt",
  quantityDelta: 5, reason: "Received order", recordedAt: "2026-10-20T12:00:00Z", actorMemberId: "member-1",
};

function screen(mutate: AppScreenProps["mutate"] = jest.fn(async () => true), materialTransactions: MaterialTransaction[] = [], seedMaterial = material) {
  const props = ({
    materialsBrowse: {
      filters: { search: "", category: "all", stock: "all" }, updateFilters: jest.fn(),
      rows: [{ id: "steel", name: "Steel", category: "metal", onHand: seedMaterial.onHandQuantity, reorderPoint: seedMaterial.reorderPoint, openDemand: 0, openPurchaseCount: 0, openPurchaseQuantity: 0, suggestedOrderQuantity: seedMaterial.onHandQuantity === null || seedMaterial.reorderPoint === null ? null : 0, vendor: "Vendor", stock: seedMaterial.onHandQuantity === null || seedMaterial.reorderPoint === null ? "unknown" : "ok" }],
      summary: { lowStockCount: 0, suggestedRestockCount: 0 },
    },
    materialTransactions, materials: [seedMaterial], projects: [], tasks: [], membersById: {}, mutate,
    appResponsiveStyles: {}, openCreatePurchaseEditor: jest.fn(), openMaterialRestockEditor: jest.fn(),
  } as unknown) as AppScreenProps;
  const view = render(createElement(InventoryMaterialsScreen, props));
  return { view, mutate, props };
}

test("material screen exposes server transaction history in the material context", () => {
  const { view } = screen(jest.fn(async () => true), [transaction, { ...transaction, id: "tx-2", materialId: "bolts", reason: "Other delivery" }]);

  fireEvent.press(view.getByText("View stock history (1)"));
  expect(view.getByText("2026-10-20T12:00:00Z · receipt · +5 · Received order · member-1")).toBeTruthy();
  expect(view.queryByText(/Other delivery/)).toBeNull();
});

test("material consumption posts a positive quantity with an idempotency key and reason", async () => {
  const { view, mutate } = screen();
  fireEvent.press(view.getByText("Record movement"));
  fireEvent.changeText(view.getByPlaceholderText("0"), "2");
  fireEvent.changeText(view.getByPlaceholderText("Why is stock changing?"), "Cutting practice pieces");

  await act(async () => {
    fireEvent.press(view.getAllByText("Record movement").at(-1)!);
  });

  await waitFor(() => expect(mutate).toHaveBeenCalledWith("/api/materials/steel/transactions", expect.objectContaining({
    method: "POST",
    body: JSON.stringify({ operationId: "operation-1", movementType: "consumption", quantity: 2, reason: "Cutting practice pieces" }),
  })));
});

test("unknown stock is labeled and consumption is unavailable", () => {
  const { view } = screen(jest.fn(async () => true), [], { ...material, onHandQuantity: null });

  expect(view.getByText("On hand Unknown | Reorder 2 | Open demand 0")).toBeTruthy();
  expect(view.getByText(/Suggested restock Unknown/u)).toBeTruthy();
  fireEvent.press(view.getByText("Record movement"));
  expect(view.getByLabelText("Movement: Receipt")).toBeTruthy();
  fireEvent.press(view.getByLabelText("Movement: Receipt"));
  expect(view.queryByText("Consumption")).toBeNull();
});

test("unset reorder point is displayed as not set", () => {
  const { view } = screen(jest.fn(async () => true), [], { ...material, reorderPoint: null });

  expect(view.getByText("On hand 5 | Reorder Not set | Open demand 0")).toBeTruthy();
  expect(view.getByText(/Suggested restock Unknown/u)).toBeTruthy();
});

test("failed stock movement keeps its draft and operation ID, then reopening starts fresh", async () => {
  jest.mocked(randomUUID).mockReturnValueOnce("first-movement").mockReturnValueOnce("second-movement");
  const mutate = jest.fn(async (_path: string, _init: RequestInit) => true).mockResolvedValueOnce(false);
  const { view } = screen(mutate);
  const open = () => fireEvent.press(view.getByText("Record movement"));
  const save = async () => act(async () => { fireEvent.press(view.getAllByText("Record movement").at(-1)!); });
  open();
  fireEvent.changeText(view.getByLabelText("Quantity (sheet)"), "2");
  fireEvent.changeText(view.getByLabelText("Reason"), "Repair");
  await save();
  expect(view.getByLabelText("Reason").props.value).toBe("Repair");
  await save();
  expect(view.queryByLabelText("Reason")).toBeNull();
  open();
  expect(view.getByLabelText("Reason").props.value).toBe("");
  expect(view.getByLabelText("Quantity (sheet)").props.value).toBe("");
  fireEvent.changeText(view.getByLabelText("Quantity (sheet)"), "1");
  fireEvent.changeText(view.getByLabelText("Reason"), "Test");
  await save();
  expect(mutate.mock.calls.map(([, init]) => JSON.parse(String(init.body)).operationId))
    .toEqual(["first-movement", "first-movement", "second-movement"]);
});

test("a refreshed catalog prevents stale consumption and dismisses a material that leaves the view", async () => {
  const { view, props, mutate } = screen();
  fireEvent.press(view.getByText("Record movement"));
  fireEvent.changeText(view.getByLabelText("Quantity (sheet)"), "2");
  fireEvent.changeText(view.getByLabelText("Reason"), "Repair");
  view.rerender(createElement(InventoryMaterialsScreen, { ...props, materials: [{ ...material, onHandQuantity: null }] }));
  expect(view.getByRole("alert")).toBeTruthy();
  await act(async () => { fireEvent.press(view.getAllByText("Record movement").at(-1)!); });
  expect(mutate).not.toHaveBeenCalled();
  expect(view.getByLabelText("Reason").props.value).toBe("Repair");
  view.rerender(createElement(InventoryMaterialsScreen, { ...props, materialsBrowse: { ...props.materialsBrowse, rows: [] } }));
  expect(view.queryByLabelText("Reason")).toBeNull();
  view.rerender(createElement(InventoryMaterialsScreen, props));
  expect(view.queryByLabelText("Reason")).toBeNull();
});

test("a pending save cannot dismiss a later draft for the same material", async () => {
  let acknowledge!: (ok: boolean) => void;
  const { view, props } = screen(() => new Promise((resolve) => { acknowledge = resolve; }));
  fireEvent.press(view.getByText("Record movement"));
  fireEvent.changeText(view.getByLabelText("Quantity (sheet)"), "1");
  fireEvent.changeText(view.getByLabelText("Reason"), "First movement");
  fireEvent.press(view.getAllByText("Record movement").at(-1)!);
  view.rerender(createElement(InventoryMaterialsScreen, { ...props, materialsBrowse: { ...props.materialsBrowse, rows: [] } }));
  view.rerender(createElement(InventoryMaterialsScreen, props));
  fireEvent.press(view.getByText("Record movement"));
  fireEvent.changeText(view.getByLabelText("Reason"), "Second movement");
  await act(async () => acknowledge(true));
  expect(view.getByLabelText("Reason").props.value).toBe("Second movement");
});
