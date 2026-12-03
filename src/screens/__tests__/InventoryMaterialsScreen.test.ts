import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { createElement } from "react";
import { randomUUID } from "expo-crypto";
import contract from "../../../contracts/platform/bootstrap/v1/contract.json";
import { MATERIAL_CATEGORY_OPTIONS } from "../../ui/constants";
import type { Material, MaterialTransaction } from "../../types/domain";
import type { AppScreenProps } from "../types";
import { InventoryMaterialsScreen } from "../inventory/InventoryMaterialsScreen";

jest.mock("expo-crypto", () => ({
  randomUUID: jest.fn(() => "operation-1"),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: async (_alg: string, value: string) => Buffer.from(value).toString("hex"),
}));
jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => store.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { store.set(key, value); },
    deleteItemAsync: async (key: string) => { store.delete(key); },
  };
});

const material: Material = {
  id: "steel", name: "Steel", category: "metal", unit: "sheet", onHandQuantity: 5,
  reorderPoint: 2, location: "Rack A", preferredVendorId: null, notes: "",
};
const transaction: MaterialTransaction = {
  id: "tx-1", operationId: "purchase-1", materialId: "steel", movementType: "receipt",
  quantityDelta: 5, reason: "Received order", recordedAt: "2026-10-20T12:00:00Z", actorMemberId: "member-1",
};

function screen(mutate: AppScreenProps["mutate"] = jest.fn(async () => true), materialTransactions: MaterialTransaction[] = [], seedMaterial = material, owner = "server/account") {
  const props = ({
    stockMovementOwner: owner,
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

test("platform categories appear in order and send their recorded IDs from the matching view", async () => {
  const { view, props, mutate } = screen();
  const categories = contract.properties.materials.items.properties.category.enum;
  expect(MATERIAL_CATEGORY_OPTIONS.map(({ id }) => id)).toEqual(categories);
  for (const id of categories) {
    if (id === "tool") continue;
    const label = id.charAt(0).toUpperCase() + id.slice(1);
    fireEvent.press(view.getByText(label));
    expect(props.materialsBrowse.updateFilters).toHaveBeenLastCalledWith({ category: id });
  }
  expect(view.queryByText("Tool")).toBeNull();

  view.rerender(createElement(InventoryMaterialsScreen, {
    ...props,
    materials: [{ ...material, category: "tool" }],
    materialsBrowse: {
      ...props.materialsBrowse,
      kind: "tools",
      rows: props.materialsBrowse.rows.map((row) => ({ ...row, category: "tool" as const })),
    },
  }));
  fireEvent.press(view.getByText("Tool"));
  expect(props.materialsBrowse.updateFilters).toHaveBeenLastCalledWith({ category: "tool" });
  expect(view.queryByText("Metal")).toBeNull();
  await act(async () => fireEvent.press(view.getByText("Record adjustment")));
  fireEvent.changeText(view.getByPlaceholderText("0"), "1");
  fireEvent.changeText(view.getByPlaceholderText("Why is stock changing?"), "Count correction");
  await act(async () => fireEvent.press(view.getAllByText("Record adjustment").at(-1)!));
  expect(mutate).toHaveBeenCalledWith("/api/materials/steel/transactions", expect.objectContaining({
    body: expect.stringContaining('"movementType":"adjustment"'),
  }), expect.any(Function));
});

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
  }), expect.any(Function)));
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

test("reopening an uncertain movement confirms it once and a later identical movement uses a new ID", async () => {
  jest.mocked(randomUUID).mockReturnValueOnce("movement-a").mockReturnValueOnce("movement-b")
    .mockReturnValueOnce("reopen-a").mockReturnValueOnce("new-movement");
  const ledger = new Map<string, number>();
  let loseReply = true;
  const mutate = jest.fn(async (_path: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body));
    ledger.set(payload.operationId, payload.quantity);
    if (loseReply) { loseReply = false; return false; }
    return true;
  });
  const enter = (view: ReturnType<typeof screen>["view"]) => {
    fireEvent.changeText(view.getByLabelText("Quantity (sheet)"), "2");
    fireEvent.changeText(view.getByLabelText("Reason"), "Repair");
  };
  const open = async (owner: string) => {
    const { view } = screen(mutate, [], material, owner);
    await act(async () => fireEvent.press(view.getByText("Record movement")));
    return view;
  };
  const submit = async (view: ReturnType<typeof screen>["view"], label: string) => {
    await act(async () => fireEvent.press(view.getAllByText(label).at(-1)!));
  };
  let view = await open("server/account-one");
  enter(view);
  await submit(view, "Record movement");
  await view.findByText("Confirm previous movement");
  view.unmount();
  view = await open("server/account-two");
  expect(view.queryByText("Confirm previous movement")).toBeNull();
  enter(view);
  await submit(view, "Record movement");
  view.unmount();
  view = await open("server/account-one");
  await view.findByText("Confirm previous movement");
  await submit(view, "Confirm previous movement");
  expect([...ledger.entries()]).toEqual([["movement-a", 2], ["movement-b", 2]]);
  await act(async () => fireEvent.press(view.getByText("Record movement")));
  enter(view);
  await submit(view, "Record movement");
  expect([...ledger.keys()]).toEqual(["movement-a", "movement-b", "new-movement"]);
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
  await act(async () => { fireEvent.press(view.getAllByText("Record movement").at(-1)!); });
  view.rerender(createElement(InventoryMaterialsScreen, { ...props, materialsBrowse: { ...props.materialsBrowse, rows: [] } }));
  view.rerender(createElement(InventoryMaterialsScreen, props));
  fireEvent.press(view.getByText("Record movement"));
  await view.findByText("Confirm previous movement");
  await act(async () => acknowledge(true));
  expect(view.getByText("Confirm previous movement")).toBeTruthy();
});
