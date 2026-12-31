import { act, fireEvent, render } from "@testing-library/react-native";
import * as responsive from "../../ui/responsive";
import { createElement } from "react";
import { randomUUID } from "expo-crypto";
import { appThemes, statusToneColors } from "../../theme";
import { AppThemeProvider } from "../../ui/themeContext";
import type { Material, MaterialTransaction } from "../../types/domain";
import type { AppScreenProps } from "../types";
import { InventoryMaterialsScreen } from "../inventory/InventoryMaterialsScreen";

jest.mock("expo-camera", () => ({
  Camera: { requestCameraPermissionsAsync: async () => ({ granted: true }) },
  CameraView: "View",
}));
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

function screen(mutate: AppScreenProps["mutate"] = jest.fn(async () => true), materialTransactions: MaterialTransaction[] = [], seedMaterial = material, owner = "server/account", receive = false) {
  const props = ({
    stockMovementOwner: owner, canMentorApprove: receive,
    purchaseItems: [{ id: "order", materialId: "steel", quantity: 4, title: "Sheet",
      orderStatus: "shipped", approvalStatus: "approved", receipts: [{ operationId: "old", quantity: 1 }] }],
    materialsBrowse: {
      filters: { search: "", category: "all", stock: "all" }, updateFilters: jest.fn(),
      rows: [{ id: "steel", name: "Steel", category: "metal", onHand: seedMaterial.onHandQuantity, reorderPoint: seedMaterial.reorderPoint, location: seedMaterial.location, openPurchaseCount: 0, openPurchaseQuantity: 0, suggestedOrderQuantity: seedMaterial.onHandQuantity === null || seedMaterial.reorderPoint === null ? null : 0, stock: seedMaterial.onHandQuantity === null || seedMaterial.reorderPoint === null ? "unknown" : "ok" }],
      summary: { lowStockCount: 0, suggestedRestockCount: 0 },
    },
    materialTransactions, materials: [seedMaterial], projects: [],
    tasks: Array.from({ length: 31 }, (_, index) => ({ id: `task-${index}`, title: `Repair ${index}` })),
    membersById: {}, mutate,
    appResponsiveStyles: {}, openCreatePurchaseEditor: jest.fn(), openMaterialRestockEditor: jest.fn(),
  } as unknown) as AppScreenProps;
  const view = render(createElement(AppThemeProvider, { value: { mode: "dark", colors: appThemes.dark } },
    createElement(InventoryMaterialsScreen, props)));
  return { view, mutate, props };
}

test("bin scans select local inventory and uncertain movements replay only once", async () => {
  jest.mocked(randomUUID).mockReturnValueOnce("movement-a").mockReturnValueOnce("movement-b")
    .mockReturnValueOnce("reopen-a").mockReturnValueOnce("new-movement");
  const phone = responsive.getResponsiveMetrics(390);
  const metrics = jest.spyOn(responsive, "getResponsiveMetrics").mockReturnValue(phone);
  const scan = screen();
  expect(scan.view.getByText("Scan bin")).toHaveStyle({ color: appThemes.dark.navyInk });
  expect(scan.view.getByText(/stock ok/i)).toHaveStyle({ color: statusToneColors.success.darkInk });
  expect(scan.view.getByText(/On hand 5 sheet · Rack A/)).toBeTruthy();
  expect(scan.view.queryByText(/Suggested restock/)).toBeNull();
  expect(scan.view.queryByText("All stock")).toBeNull();
  fireEvent.press(scan.view.getByText("Filters"));
  expect(scan.view.getByText("All stock")).toBeTruthy();
  fireEvent.press(scan.view.getByText("Details"));
  expect(scan.view.getByText(/Suggested restock/)).toBeTruthy();
  fireEvent.press(scan.view.getByText("Hide"));
  expect(scan.view.queryByText(/Suggested restock/)).toBeNull();
  await act(async () => fireEvent.press(scan.view.getByText("Scan bin")));
  fireEvent(scan.view.getByLabelText("Scan inventory QR code"), "barcodeScanned", { data: "https://shop/?view=resources-materials&material=unknown" });
  expect(scan.view.getByText(/Unknown inventory label/)).toBeTruthy();
  await act(async () => fireEvent.press(scan.view.getByText("Scan bin")));
  fireEvent(scan.view.getByLabelText("Scan inventory QR code"), "barcodeScanned", { data: "https://shop/?view=resources-materials&material=steel" });
  expect(scan.props.materialsBrowse.updateFilters).toHaveBeenCalledWith({ search: "#steel", category: "all", stock: "all" });
  expect(scan.mutate).not.toHaveBeenCalled();
  expect(scan.view.queryByText(/Receive · Sheet/)).toBeNull();
  expect(scan.view.queryByText("All stock")).toBeNull();
  scan.view.unmount();
  const noThreshold = screen(undefined, [], { ...material, reorderPoint: null });
  expect(noThreshold.view.getByText("No reorder point")).toBeTruthy();
  expect(noThreshold.view.queryByText("Quantity unknown")).toBeNull();
  noThreshold.view.unmount();
  metrics.mockRestore();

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
    fireEvent.press(view.getByText("No linked task"));
    expect(view.queryByText("Repair 30")).toBeNull();
    fireEvent.press(view.getByText("Show more"));
    fireEvent.press(view.getByText("Repair 30"));
    expect(view.getByLabelText("Task (optional): Repair 30")).toBeTruthy();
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
  view.unmount();

  const openReceipt = async () => {
    const next = screen(mutate, [], material, "server/account-one", true);
    await submit(next.view, "Receive · Sheet · order · 3 remaining");
    return next.view;
  };
  loseReply = true;
  view = await openReceipt();
  expect(view.getByLabelText("Quantity received").props.value).toBe("3");
  expect(view.getByText("Storage location · Rack A")).toBeTruthy();
  fireEvent.changeText(view.getByLabelText("Quantity received"), "1.123456789012");
  await submit(view, "Confirm delivery");
  expect(view.getByText(/Delivery unconfirmed/)).toBeTruthy();
  view.unmount();
  view = await openReceipt();
  await submit(view, "Retry same receipt");
  const delivery = mutate.mock.calls.at(-1)!;
  expect(delivery.slice(0, 2)).toEqual(mutate.mock.calls.at(-2)!.slice(0, 2));
  expect(delivery[0]).toBe("/api/purchases/order/receipts");
  expect(JSON.parse(String(delivery[1].body))).toEqual({ operationId: expect.any(String), quantity: 1.123456789012, location: "Rack A" });
});
