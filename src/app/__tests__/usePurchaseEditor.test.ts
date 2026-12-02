import { act, renderHook } from "@testing-library/react-native";
import { usePurchaseEditor } from "../editorModals/usePurchaseEditor";
import { mecoSnapshot } from "../../data/__tests__/fixtures/mockData";

jest.mock("expo-crypto", () => ({ ...jest.requireActual("expo-crypto"), randomUUID: () => jest.requireActual("node:crypto").randomUUID() }));
const purchase = mecoSnapshot.purchaseItems[0];
function setup(canMentorApprove = false, succeeds = true) {
  const mutate = jest.fn(async (_path: string, _init: RequestInit) => succeeds);
  return { mutate, ...renderHook(() => usePurchaseEditor({ tasks: mecoSnapshot.tasks, projects: mecoSnapshot.projects, workTypes: mecoSnapshot.workTypes, materials: [], vendors: mecoSnapshot.vendors, purchaseItems: mecoSnapshot.purchaseItems, canMentorApprove, mutate })) };
}

test("purchase creation links commercial state to one procurement Task", async () => {
  const { result, mutate } = setup();
  act(() => result.current.open());
  act(() => result.current.updateDraft({ taskId: mecoSnapshot.tasks[0].id, title: "Order motor", vendorId: mecoSnapshot.vendors[0].id, quantity: "2", amount: "45" }));
  await act(async () => { await result.current.save(); });
  expect(mutate.mock.calls[0][0]).toBe("/api/purchases");
  const body = JSON.parse(mutate.mock.calls[0][1].body as string);
  expect(body).toMatchObject({ taskId: mecoSnapshot.tasks[0].id, title: "Order motor", approvalStatus: "pending", orderStatus: "not-ordered" });
  expect(body.quotes[0]).toMatchObject({ vendorId: mecoSnapshot.vendors[0].id, amount: { amount: 45, currency: "USD" } });
  expect(body).not.toHaveProperty("requestedById");
});

test("editing and deleting retain record identity and permission", async () => {
  const { result, mutate } = setup(true);
  act(() => result.current.open(purchase));
  await act(async () => { await result.current.save(); });
  expect(mutate.mock.calls[0][0]).toBe(`/api/purchases/${purchase.id}`);
  expect(mutate.mock.calls[0][1].method).toBe("PATCH");
  const payload = JSON.parse(mutate.mock.calls[0][1].body as string);
  for (const field of ["partDefinitionId", "approvalStatus", "approvedById", "orderStatus", "finalCost", "deliveredAt"]) expect(payload).not.toHaveProperty(field);
  act(() => result.current.open(purchase));
  await act(async () => { await result.current.deletePurchase(); });
  expect(mutate.mock.calls[1][1].method).toBe("DELETE");
});

test("restock creates a commercial draft that still requires a procurement Task", () => {
  const { result } = setup();
  act(() => result.current.restock({ id: "steel", name: "Steel", category: "metal", onHand: 1, reorderPoint: 6, openDemand: 0, openPurchaseCount: 0, openPurchaseQuantity: 0, suggestedOrderQuantity: 4, vendor: "See purchasing records", stock: "low" }));
  expect(result.current).toMatchObject({ id: null, visible: true, draft: { title: "Restock Steel", taskId: "", quantity: "4", materialId: "steel" } });
});

test("invalid drafts are retained until required procurement ownership is supplied", async () => {
  const { result, mutate } = setup(true, false);
  act(() => result.current.open());
  act(() => result.current.updateDraft({ title: "Order hardware", quantity: "0" }));
  await act(async () => { await result.current.save(); });
  expect(mutate).not.toHaveBeenCalled();
  expect(result.current.error).toContain("procurement task");
  expect(result.current.visible).toBe(true);
});

test("an unrelated purchase edit preserves alternative quote, reference, currency and dates", async () => {
  const alternative = { ...purchase.quotes[0], id: "alternative", vendorId: "another-vendor", amount: { amount: 72, currency: "CAD" } };
  const item = { ...purchase, quotes: [alternative, { id: "quote", url: "https://vendor.example/quote", expiresAt: "2026-02-01", vendorId: mecoSnapshot.vendors[0].id, reference: "RFQ-12", amount: { amount: 40, currency: "EUR" }, quotedAt: "2026-01-01T00:00:00Z" }], selectedQuoteId: "quote" };
  const mutate = jest.fn(async (_path: string, _init: RequestInit) => true);
  const { result } = renderHook(() => usePurchaseEditor({ tasks: mecoSnapshot.tasks, projects: mecoSnapshot.projects, workTypes: mecoSnapshot.workTypes, materials: [], vendors: mecoSnapshot.vendors, purchaseItems: [item], canMentorApprove: true, mutate }));
  act(() => result.current.open(item));
  act(() => result.current.updateDraft({ title: "Updated title" }));
  await act(async () => { await result.current.save(); });
  expect(JSON.parse(mutate.mock.calls[0][1].body as string)).not.toHaveProperty("quotes");
  act(() => result.current.open(item));
  act(() => result.current.updateDraft({ amount: "45" }));
  await act(async () => { await result.current.save(); });
  expect(JSON.parse(mutate.mock.calls[1][1].body as string)).toMatchObject({
    selectedQuoteId: "quote", quotes: [alternative, { ...item.quotes[1], amount: { amount: 45, currency: "EUR" } }],
  });
  act(() => result.current.open(item));
  act(() => result.current.selectVendor(alternative.vendorId));
  expect(result.current.draft.amount).toBe("72");
  act(() => result.current.selectVendor(""));
  await act(async () => { await result.current.save(); });
  expect(JSON.parse(mutate.mock.calls[2][1].body as string)).toMatchObject({ selectedQuoteId: null, quotes: item.quotes });
});

test("disallows short titles, sub-unit quantities and fractions for discrete parts", async () => {
  const { result, mutate } = setup();
  act(() => result.current.open());
  act(() => result.current.updateDraft({ taskId: mecoSnapshot.tasks[0].id, title: " A ", quantity: "1" }));
  await act(async () => result.current.save());
  expect(result.current.error).toMatch(/3 characters/);
  act(() => result.current.updateDraft({ title: "Cable", quantity: "0.5" }));
  await act(async () => result.current.save());
  expect(result.current.error).toMatch(/at least 1/);
  act(() => result.current.open(purchase));
  act(() => result.current.updateDraft({ quantity: "1.5" }));
  await act(async () => result.current.save());
  expect(result.current.error).toMatch(/whole number/);
  expect(mutate).not.toHaveBeenCalled();
  act(() => result.current.close());
  act(() => result.current.open({ ...purchase, sourceReference: "Historical inventory" }));
  expect(result.current.visible).toBe(false);
});

test("selects outsourced robot manufacturing tasks for service orders", async () => {
  const task = mecoSnapshot.tasks[0];
  const details = {
    part: { kind: "provisional" as const, partNumber: "A", revision: "1" },
    material: { kind: "specified-material" as const, name: "Aluminum" },
    quantity: 1, processId: "machining", fulfillmentSource: "outsourced" as const,
    fileArtifactIds: [], tolerances: [], qaRequirements: [],
  };
  const service = { ...task, id: "outsourced", projectId: mecoSnapshot.projects[0].id, workTypeId: "manufacturing", manufacturingDetails: details };
  const inHouse = { ...service, id: "in-house", manufacturingDetails: { ...details, fulfillmentSource: "in-house" as const } };
  const tasks = [task, service, inHouse, { ...service, id: "outreach", projectId: "outreach-project" }, { ...service, id: "planning", workTypeId: "outreach-planning" }];
  const mutate = jest.fn(async (_path: string, _init: RequestInit) => true);
  const { result } = renderHook(() => usePurchaseEditor({ ...mecoSnapshot, tasks, materials: [], canMentorApprove: true, mutate }));
  act(() => result.current.open());
  expect(result.current.taskOptions.map((option) => option.id)).toEqual([task.id]);
  act(() => result.current.updateDraft({ kind: "manufacturing-service", title: "Machine bracket", taskId: inHouse.id, quantity: "1.5" }));
  expect(result.current.taskOptions.map((option) => option.id)).toEqual([service.id]);
  await act(async () => result.current.save());
  expect(mutate).not.toHaveBeenCalled();
  act(() => result.current.updateDraft({ taskId: service.id }));
  await act(async () => result.current.save());
  expect(JSON.parse(mutate.mock.calls[0][1].body as string)).toMatchObject({ taskId: service.id, quantity: 1.5 });
});
