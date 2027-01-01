import { createElement, Fragment, type ReactElement } from "react";
import { act, fireEvent, render, renderAsync, waitFor } from "@testing-library/react-native";
import App from "../../../App";
import { getWorkLogDraftOwnerKey } from "../appModel";
import { isLocalDevAuthBypassEnabled } from "../../data/devAuthBypass";
import { ApiRequestError, requestJson, resolveApiBaseUrl } from "../../data/api";
import { mecoSnapshot } from "../../data/__tests__/fixtures/mockData";
import { LoginScreen } from "../components/LoginScreen";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { loadPersistedAuthSession, savePersistedAuthSession } from "../../services/authSessionStorage";
import type { AppScreenProps } from "../../screens/types";
import type { TaskScreenProps } from "../../screens/tasks/taskScreenTypes";
import * as timerStorage from "../../services/workLogTimerNotifications";
import * as draftStorage from "../../services/workLogDraftStorage";
import { enqueuePendingWorkLogDraft } from "../../services/workLogDraftSync";
import contract from "../../../contracts/platform/bootstrap/v1/contract.json";
import type { QaRequest } from "../../types/domain";

jest.mock("expo-crypto", () => ({ ...jest.requireActual("expo-crypto"), randomUUID: () => jest.requireActual("node:crypto").randomUUID() }));
jest.mock("../../data/api", () => ({ ...jest.requireActual("../../data/api"), requestJson: jest.fn() }));
jest.mock("../../data/devAuthBypass", () => ({ ...jest.requireActual("../../data/devAuthBypass"), isLocalDevAuthBypassEnabled: jest.fn(() => true) }));
jest.mock("../components/LoginScreen", () => ({ LoginScreen: jest.fn(() => null) }));
jest.mock("../components/WorkspaceShell", () => ({ WorkspaceShell: jest.fn(({ activeTab, activeTabContent, editorModals }) => activeTab === "work-activity" || activeTab === "resources-tools" ? activeTabContent : editorModals) }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined), getAllKeys: jest.fn(async () => []) }));
jest.mock("../../services/authSessionStorage", () => ({ getOrCreateAuthDeviceNumber: jest.fn(async () => "test"), loadPersistedAuthSession: jest.fn(async () => null), clearPersistedAuthSession: jest.fn(async () => undefined), savePersistedAuthSession: jest.fn(async () => undefined) }));
jest.mock("../../services/workLogTimerNotifications", () => ({ cancelWorkLogTimerReminders: jest.fn(async () => undefined), clearPersistedWorkLogTimerState: jest.fn(async () => undefined), restorePersistedWorkLogTimerReminder: jest.fn(async () => null), persistWorkLogTimerState: jest.fn(async () => undefined), schedulePersistedWorkLogTimerReminders: jest.fn(async () => []) }));

const task = { ...mecoSnapshot.tasks[0], status: "waiting-for-qa", isBlocked: false, isWaitingOnDependency: false };
let reports: object[];
let qaRequests: QaRequest[];
let failSave: boolean;
let failRefresh: boolean;
const request = jest.mocked(requestJson);
function shell() { return jest.mocked(WorkspaceShell).mock.calls.at(-1)![0]; }
function screenProps() { return (shell().activeTabContent as ReturnType<typeof createElement<{ screenProps: AppScreenProps }>>).props.screenProps; }
function taskProps() { return (shell().activeTabContent as ReactElement<{ taskContent: ReactElement<TaskScreenProps> }>).props.taskContent.props; }

beforeEach(() => {
  jest.clearAllMocks(); jest.mocked(isLocalDevAuthBypassEnabled).mockReturnValue(true); reports = []; qaRequests = []; failSave = false; failRefresh = false; jest.mocked(loadPersistedAuthSession).mockResolvedValue(null);
  request.mockImplementation(async (_base, path, init) => {
    if (path === "/api/auth/config") return { enabled: false, hostedDomain: "mecorobotics.org", emailEnabled: true };
    if (path === "/api/bootstrap") {
      if (failRefresh) throw new Error("Refresh unavailable");
      return { ...mecoSnapshot, tasks: [task], reports: [...reports], qaRequests: [...qaRequests], taskDependencies: [] };
    }
    if (path === "/api/qa-reports/submit") {
      if (failSave) throw new Error("Report write failed");
      const body = JSON.parse(String(init?.body));
      const command = contract.x_commands.qaSubmit;
      expect(Object.keys(body)).toEqual(expect.arrayContaining(command.required));
      expect(Object.keys(body).filter((key) => !(key in command.properties))).toEqual([]);
      expect(body.reportType).toBe("qa");
      expect(new Date(body.createdAt).toISOString()).toBe(body.createdAt);
      const item = { ...body, id: "persisted-report" };
      reports.push(item); return { item };
    }
    if (path === "/api/work-logs" && init?.method === "POST") return { item: { ...JSON.parse(String(init.body)), id: "saved-work-log" } };
    return {};
  });
});

async function signIn() {
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  await act(async () => { await jest.mocked(LoginScreen).mock.calls.at(-1)![0].signInWithDevBypass(); });
  await waitFor(() => expect(WorkspaceShell).toHaveBeenCalled());
}

const restoredSession = {
    token: "restored-token",
    refreshToken: "refresh-token",
    accessTokenExpiresAt: "2999-01-01T00:00:00.000Z",
    sessionExpiresAt: "2999-01-02T00:00:00.000Z",
    user: { accountId: "account", authProvider: "email", email: "member@mecorobotics.org", name: "Member", picture: null, hostedDomain: "mecorobotics.org" },
    session: { id: "session", createdAt: "2026-01-01T00:00:00.000Z", lastUsedAt: "2026-01-01T00:00:00.000Z" },
    deviceNumber: "123456789012",
} as const;

test("refresh reconciles a timer's lost reply with the corrected server log after reopen", async () => {
  const actor = { ...mecoSnapshot.members[0], email: restoredSession.user.email };
  const payload = { date: "2026-12-01", hours: 1, notes: "Timed work", taskId: task.id, participantIds: [actor.id] };
  const id = "paused-timer-recovery";
  const ownerKey = getWorkLogDraftOwnerKey(resolveApiBaseUrl(), restoredSession.user)!;
  const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey, submissionId: id });
  jest.mocked(loadPersistedAuthSession).mockResolvedValue(restoredSession);
  const load = jest.spyOn(draftStorage, "loadPendingWorkLogDrafts").mockResolvedValue(drafts);
  const save = jest.spyOn(draftStorage, "savePendingWorkLogDrafts").mockResolvedValue();
  const normal = request.getMockImplementation()!;
  let committed = false;
  let release!: () => void;
  const confirmed = new Promise<void>(resolve => { release = resolve; });
  request.mockImplementation(async (base, path, init, ...rest) => {
    if (path === "/api/work-logs" && init?.method === "POST") {
      expect(JSON.parse(String(init.body)).submissionId).toBe(id);
      committed = true;
      throw new Error("Connection closed before reply");
    }
    const result = await normal(base, path, init, ...rest);
    if (path !== "/api/bootstrap") return result;
    if (committed) await confirmed;
    return { ...result as object, members: [actor], workLogs: committed ? [{
      ...payload, id: "saved", submissionId: id, createdById: actor.id, notes: "Corrected by mentor",
    }] : [] };
  });
  const view = await renderAsync(createElement(App));
  try {
    await waitFor(() => expect(screenProps().workLogBrowse.failedRows).toHaveLength(1));
    expect(screenProps().workLogBrowse.summary).toContainEqual({ label: "Failed", value: "1" });
    expect(screenProps().workLogBrowse.summary).toContainEqual({ label: "Tracked hours", value: "0h" });
    const filters = { search: "hidden", subsystemId: "unrelated", sort: "oldest" } as const;
    act(() => screenProps().workLogBrowse.updateFilters(filters));
    act(() => shell().onSelectTab("work-activity"));
    expect(view.queryByText("Timed work")).toBeNull();
    fireEvent.press(view.getByText("Review failed drafts (1)"));
    expect(view.getByText("Timed work")).toBeTruthy();
    fireEvent.press(view.getByText("Back to logs"));
    expect(view.queryByText("Timed work")).toBeNull();
    expect(screenProps().workLogBrowse.filters).toEqual(filters);
    act(() => shell().onSelectTab("home"));
    act(() => screenProps().workLogBrowse.resetFilters());
    await act(async () => release());
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(ownerKey, []));
    expect(screenProps().workLogBrowse.rows.map((row) => row.notes)).toEqual(["Corrected by mentor"]);
    expect(taskProps().queue.taskSummary).toContainEqual({ label: "Logged", value: "1h" });
    act(() => screenProps().workLogBrowse.updateFilters({ search: "Timed work" }));
    expect(screenProps().workLogBrowse.rows).toEqual([]);
    expect(screenProps().workLogBrowse.summary).toContainEqual({ label: "Tracked hours", value: "0h" });
    expect(taskProps().queue.taskSummary).toContainEqual({ label: "Logged", value: "1h" });
    expect(screenProps().syncError).toBeNull();
  } finally {
    release();
    await view.unmountAsync();
    load.mockRestore();
    save.mockRestore();
  }
});

test("QA uses one atomic command, survives bootstrap and retains a failed draft", async () => {
  const photoUrl = "https://example.org/bearing.jpg";
  const bootstrap = request.getMockImplementation()!;
  request.mockImplementation(async (...args) => {
    const result = await bootstrap(...args);
    if (args[1] !== "/api/bootstrap") return result;
    return { ...result as object, workLogs: [{
      id: "bearing", taskId: task.id, date: "2026-05-01", hours: 1, notes: "", participantIds: [mecoSnapshot.members[1].id], photoUrl,
    }] };
  });
  const view = render(createElement(Fragment, null, createElement(App)));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.press(view.getByText(/Use work photo ·/));
  fireEvent.press(view.getByText("Remove QA photo"));
  fireEvent.press(view.getByText(/Use work photo ·/));
  fireEvent.changeText(view.getByLabelText("Notes"), "Bearing inspection passed");
  expect(view.queryAllByRole("checkbox", { checked: true })).toHaveLength(0);
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(view.getByText("Add participants before saving this QA report.")).toBeTruthy();
  expect(request.mock.calls.some(([, path]) => path === "/api/qa-reports/submit")).toBe(false);
  fireEvent.press(view.getByRole("checkbox", { name: mecoSnapshot.members[1].name }));
  failSave = true;
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(view.getByLabelText("Notes").props.value).toBe("Bearing inspection passed");
  expect(reports).toHaveLength(0);
  failSave = false;
  failRefresh = true;
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(reports).toEqual([expect.objectContaining({ photoUrl, status: "submitted", participantIds: [mecoSnapshot.members[1].id], reviewedById: null, reviewedAt: null })]);
  expect(view.queryByRole("button", { name: "Save QA report" })).toBeNull();
  expect(screenProps().qaReports).toEqual(expect.arrayContaining([expect.objectContaining({ id: "persisted-report", notes: "Bearing inspection passed" })]));
  expect(request.mock.calls.filter(([, , init]) => init?.method === "POST").map(([, path]) => path)).toEqual(["/api/qa-reports/submit", "/api/qa-reports/submit"]);
  view.unmount();
  failRefresh = false;
  render(createElement(App));
  await signIn();
  expect(screenProps().qaReports[0]).toMatchObject({ id: "persisted-report", photoUrl });
});

test.each(["accept", "reject"])("a replaced QA editor ignores the prior save's %s result", async (outcome) => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve, reject) => {
    finish = outcome === "accept" ? resolve : () => reject(new Error("Prior draft failed"));
  });
  const original = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, ...rest) => {
    if (path === "/api/qa-reports/submit") await pending;
    return original(base, path, ...rest);
  });
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.press(view.getByRole("checkbox", { name: mecoSnapshot.members[1].name }));
  fireEvent.changeText(view.getByLabelText("Notes"), "First inspection");
  fireEvent.press(view.getByRole("button", { name: "Save QA report" }));
  await waitFor(() => expect(request.mock.calls.some(([, path]) => path === "/api/qa-reports/submit")).toBe(true));
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.changeText(view.getByLabelText("Notes"), "Second inspection");
  expect(view.getByRole("button", { name: "Cancel" })).toBeEnabled();

  await act(async () => { finish(); });
  expect(view.getByLabelText("Notes").props.value).toBe("Second inspection");
  expect(view.queryByText("Prior draft failed")).toBeNull();
  await waitFor(() => expect(screenProps().qaReports.map((report) => report.notes)).toEqual(outcome === "accept" ? ["First inspection"] : []));
});

test("subject-only QA stays separate from task requests through retries and failed refreshes", async () => {
  const originalRequest = request.getMockImplementation()!;
  let rejectRequest = true;
  let acknowledge!: () => void;
  const waitingForResponse = new Promise<void>((resolve) => { acknowledge = resolve; });
  request.mockImplementation(async (base, path, init, ...rest) => {
    if (path === "/api/qa-requests" && init?.method === "POST") {
      if (rejectRequest) throw new Error("Request temporarily unavailable");
      await waitingForResponse;
      const item = { ...JSON.parse(String(init.body)), id: "server-qa", status: "requested", createdAt: new Date().toISOString() };
      qaRequests = [item];
      return { item, task: item.targetRefs.length ? task : null };
    }
    const response = await originalRequest(base, path, init, ...rest);
    if (path === "/api/bootstrap") return { ...response as object, tasks: [{ ...task, status: "in-progress" }] };
    if (path === "/api/qa-reports/submit") {
      const body = JSON.parse(String(init?.body));
      if (body.status === "reviewed") qaRequests = qaRequests.filter((row) => !body.targetRefs.some((ref: { kind: string; id: string }) => ref.kind === "qa-request" && ref.id === row.id));
    }
    return response;
  });
  const workspace = jest.mocked(WorkspaceShell);
  const defaultWorkspace = workspace.getMockImplementation()!;
  workspace.mockImplementation(({ activeTabContent, editorModals }) => createElement(Fragment, null, activeTabContent, editorModals));
  try {
    const setAccount = (id: string, role: "student" | "mentor") => {
      jest.mocked(loadPersistedAuthSession).mockResolvedValue({ ...restoredSession, user: {
        ...restoredSession.user, role, accountId: id, email: id + "@team7667.org",
      } });
    };
    setAccount("ava", "student");
    const view = render(createElement(App));
    await waitFor(() => expect(WorkspaceShell).toHaveBeenCalled());
    act(() => screenProps().setActiveTab("work-reports"));
    fireEvent.press(view.getByText("Pending QA"));
    fireEvent.press(view.getByText("Request QA"));
    fireEvent.press(view.getByLabelText("Project: Robot"));
    fireEvent.press(view.getByText("Training"));
    fireEvent.changeText(view.getByLabelText("What needs QA"), "Inspect harness");
    fireEvent.press(view.getByLabelText("Linked task: No linked task"));
    fireEvent.press(view.getByText(task.title));
    expect(view.getByLabelText("What needs QA").props.value).toBe("Inspect harness");
    fireEvent.press(view.getByLabelText(`Linked task: ${task.title}`));
    fireEvent.press(view.getByText("No linked task"));
    await act(async () => fireEvent.press(view.getByRole("button", { name: "Submit request" })));
    expect(view.getByText("Request temporarily unavailable")).toBeTruthy();
    expect(view.getByLabelText("What needs QA").props.value).toBe("Inspect harness");
    rejectRequest = false;
    failRefresh = true;
    const submit = view.getByRole("button", { name: "Submit request" });
    fireEvent.press(submit);
    fireEvent.press(submit);
    fireEvent.press(view.getByRole("button", { name: "Cancel" }));
    expect(view.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(request.mock.calls.filter(([, path]) => path === "/api/qa-requests")).toHaveLength(2);
    await act(async () => { acknowledge(); });
    expect(view.queryByRole("button", { name: "Submit request" })).toBeNull();
    expect(view.getByText("Inspect harness")).toBeTruthy();
    expect(shell().syncError).toContain("Saved. Workspace refresh failed");
    fireEvent.press(view.getByText("Request QA"));
    expect(view.getByLabelText("What needs QA").props.value).toBe("");
    fireEvent.press(view.getByRole("button", { name: "Cancel" }));
    failRefresh = false;
    await act(async () => { await shell().onRefresh(); });
    expect(view.getByText("Inspect harness")).toBeTruthy();
    expect(screenProps().qaRequests).toEqual([expect.objectContaining({ id: "server-qa", projectId: "training-project",
      mentorId: "jordan", requestedById: "ava", subject: "Inspect harness", targetRefs: [] })]);
    expect(view.getByRole("button", { name: "Write report" })).toBeDisabled();
    view.unmount();
    workspace.mockClear();
    setAccount("jordan", "mentor");
    const reviewer = render(createElement(App));
    await waitFor(() => expect(WorkspaceShell).toHaveBeenCalled());
    act(() => screenProps().setActiveTab("work-reports"));
    fireEvent.press(reviewer.getByText("Pending QA"));
    fireEvent.press(reviewer.getByRole("button", { name: "Write report" }));
    expect(reviewer.queryByLabelText(/^Task:/)).toBeNull();
    expect(reviewer.queryByLabelText(/^Project:/)).toBeNull();
    fireEvent.changeText(reviewer.getByLabelText("Notes"), "Harness inspected against checklist");
    fireEvent.press(reviewer.getByRole("switch", { name: "Mentor approved" }));
    failRefresh = true;
    await act(async () => fireEvent.press(reviewer.getByRole("button", { name: "Save QA report" })));
    expect(reports).toEqual([expect.objectContaining({ status: "reviewed", projectId: "training-project",
      targetRefs: [{ kind: "qa-request", id: "server-qa" }], mentorId: "jordan", requestedById: "ava",
      summary: "Inspect harness", notes: "Harness inspected against checklist" })]);
    expect(screenProps().qaRequests).toEqual([]);
    failRefresh = false;
    await act(async () => { await shell().onRefresh(); });
    expect(reviewer.getByText("No QA requests are waiting yet.")).toBeTruthy();
    fireEvent.press(reviewer.getByText("Reports"));
    expect(reviewer.getByText("Inspect harness")).toBeTruthy();

    failRefresh = true;
    await act(async () => { await taskProps().requestTaskQa(taskProps().taskById[task.id]); });
    expect(shell().syncError).toContain("Saved. Workspace refresh failed");
    expect(taskProps().qaRequests).toEqual([expect.objectContaining({
      projectId: task.projectId, requestedById: "jordan", subject: task.title,
      targetRefs: [{ kind: "task", id: task.id }],
    })]);
    expect(taskProps().taskById[task.id].status).toBe("waiting-for-qa");
  } finally {
    workspace.mockImplementation(defaultWorkspace);
  }
});

test("accepted writes close drafts after failed refresh and stale purchase decisions refresh without replay", async () => {
  const view = render(createElement(App));
  await signIn();
  act(() => taskProps().openCreateMilestoneEditor());
  fireEvent.changeText(view.getByLabelText("Title"), "Inspection deadline");
  failRefresh = true;
  await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create milestone" })); });
  expect(request.mock.calls.filter(([, path, init]) => path === "/api/milestones" && init?.method === "POST")).toHaveLength(1);
  expect(view.queryByRole("button", { name: "Create milestone" })).toBeNull();
  expect(shell().syncError).toContain("Saved. Workspace refresh failed:");

  failRefresh = false;
  const order = { ...mecoSnapshot.purchaseItems[1], approvalStatus: "pending" as const, approvedAt: null, approvedById: null };
  const path = "/api/purchases/" + order.id;
  const previous = request.getMockImplementation()!;
  request.mockImplementation(async (base, url, ...args) => {
    if (url === path) throw new ApiRequestError("Review changed terms", 409, {});
    const data = await previous(base, url, ...args);
    return url === "/api/bootstrap" ? { ...data as object, purchaseItems: [{ ...order, quantity: 27 }] } : data;
  });
  await act(async () => { await screenProps().approvePurchaseItem(order, true); });
  expect(screenProps().purchaseItems).toContainEqual(expect.objectContaining({ id: order.id, quantity: 27, approvalStatus: "pending" }));
  expect(request.mock.calls.filter(([, url]) => url === path)).toHaveLength(1);
  expect(shell().syncError).toContain("Review changed terms");
});

test("a successful old-session bootstrap cannot overwrite the newly signed-in workspace", async () => {
  const view = render(createElement(App));
  await signIn();
  let respond!: (payload: unknown) => void;
  const originalRequest = request.getMockImplementation()!;
  act(() => {
    taskProps().queue.setFilter("taskSearch", "old task");
    screenProps().workLogBrowse.updateFilters({ search: "old work log" });
    screenProps().materialsBrowse.updateFilters({ search: "old inventory" });
    taskProps().setMilestoneSearch("old milestone");
  });
  expect(screenProps().workLogBrowse.filters.search).toBe("old work log");
  act(() => shell().onSelectTab("resources-tools"));
  fireEvent.changeText(view.getByLabelText("Search tools"), "missing wrench");
  fireEvent.press(view.getByRole("button", { name: "Reset filters" }));
  expect(view.getByLabelText("Search tools").props.value).toBe("");
  fireEvent.changeText(view.getByLabelText("Search tools"), "old tools");
  act(() => shell().onSelectTab("resources-materials"));
  expect(screenProps().materialsBrowse.filters.search).toBe("old inventory");
  let delayNextBootstrap = true;
  request.mockImplementation((base, path, ...rest) => {
    if (path === "/api/bootstrap" && delayNextBootstrap) {
      delayNextBootstrap = false;
      return new Promise((resolve) => { respond = resolve; });
    }
    return originalRequest(base, path, ...rest);
  });
  let refreshing!: Promise<void>;
  act(() => { refreshing = shell().onRefresh(); });
  await waitFor(() => expect(respond).toBeDefined());
  await act(async () => { await shell().onSignOut(); });
  await signIn();
  await act(async () => { respond({ ...mecoSnapshot, tasks: [{ ...task, id: "stale-task" }] }); await refreshing; });
  expect(screenProps().tasks).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "stale-task" })]));
  expect(taskProps().queue.filters.taskSearch).toBe("");
  expect(screenProps().workLogBrowse.filters.search).toBe("");
  expect(screenProps().materialsBrowse.filters.search).toBe("");
  expect(taskProps().milestoneSearch).toBe("");
  act(() => shell().onSelectTab("resources-tools"));
  expect(view.getByLabelText("Search tools").props.value).toBe("");
});

test("successful mobile email sign-in durably saves its session and loads theme and bootstrap with its new token", async () => {
  const mobileSession = {
    token: "new-mobile-token", refreshToken: "new-refresh-token", accessTokenExpiresAt: "2999-01-01T00:00:00Z", sessionExpiresAt: "2999-01-02T00:00:00Z",
    user: { accountId: "ava", authProvider: "email", email: "ava@team7667.org", name: "Ava Chen", picture: null, hostedDomain: "team7667.org", role: "student" },
    session: { id: "new-mobile-session", createdAt: "2026-10-10T00:00:00Z", lastUsedAt: "2026-10-10T00:00:00Z" },
  };
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => {
    if (path === "/api/auth/mobile/email/verify") return Promise.resolve(mobileSession);
    if (path === "/api/users/me/preferences") return Promise.resolve({ themeMode: "dark" });
    return originalRequest(base, path, ...rest);
  });
  render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  act(() => { jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthEmail("member@mecorobotics.org"); jest.mocked(LoginScreen).mock.calls.at(-1)![0].setHasRequestedEmailCode(true); jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthCode("123456"); });
  await act(async () => { await jest.mocked(LoginScreen).mock.calls.at(-1)![0].signInWithEmail(); });
  await waitFor(() => expect(WorkspaceShell).toHaveBeenCalled());
  expect(savePersistedAuthSession).toHaveBeenCalledWith(expect.objectContaining({ token: "new-mobile-token", deviceNumber: "test" }));
  expect(request.mock.calls.find(([, path]) => path === "/api/users/me/preferences")?.[3]).toBe("new-mobile-token");
  expect(request.mock.calls.find(([, path]) => path === "/api/bootstrap")?.[3]).toBe("new-mobile-token");
  const available = { ...mecoSnapshot.tasks[0], ownerId: null, status: "not-started" as const };
  expect(taskProps().assignmentFor({ ...available, ownerId: "ava" }).isClaimedByCurrentMember).toBe(true);
  expect(taskProps().assignmentFor(available).canClaim).toBe(true);
  expect(taskProps().assignmentFor({ ...available, projectId: "outside-roster" })).toMatchObject({ canClaim: false, canStartWork: false });
});

test("help requests persist mentor-owned task risk and survive workspace refresh", async () => {
  const originalRequest = request.getMockImplementation()!;
  const persistedRisks: object[] = [];
  request.mockImplementation(async (base, path, ...rest) => {
    if (path === "/api/risks" && rest[0]?.method === "POST") {
      const saved = { ...JSON.parse(String(rest[0].body)), id: "saved-help", createdAt: "2026-10-10T12:00:00Z", updatedAt: "2026-10-10T12:00:00Z", resolvedAt: null };
      persistedRisks.push(saved); return { item: saved };
    }
    const response = await originalRequest(base, path, ...rest);
    return path === "/api/bootstrap" ? { ...response as object, risks: [...persistedRisks] } : response;
  });
  render(createElement(App)); await signIn();
  await act(async () => {
    expect(await taskProps().requestHelp({ taskId: task.id, reason: "Verify calibration", mentorId: mecoSnapshot.members.find((member) => member.role === "mentor")!.id, requestedById: null })).toBe(true);
  });
  expect(request.mock.calls.find(([, path]) => path === "/api/risks")?.[2]?.body).toContain('"source":{"kind":"task"');
  expect(screenProps().helpRequests).toContainEqual(expect.objectContaining({ id: "saved-help", reason: "Verify calibration", status: "open" }));
});

test("timer survives cancellation and local save failures until its own work log is durable", async () => {
  const timer = { id: "paused-timer", workDate: "2026-02-16", elapsedMs: 42 * 60_000, startedAt: null, isPaused: true, reminderNotificationIds: [] };
  jest.mocked(timerStorage.restorePersistedWorkLogTimerReminder).mockResolvedValueOnce({ ...timer, elapsedMs: 12 * 60_000 });
  let finishReminders!: (ids: string[]) => void;
  jest.mocked(timerStorage.schedulePersistedWorkLogTimerReminders)
    .mockReturnValueOnce(new Promise(resolve => { finishReminders = resolve; }))
    .mockResolvedValueOnce(["current"]);
  const storage = jest.spyOn(draftStorage, "savePendingWorkLogDrafts").mockResolvedValue();
  const view = render(createElement(App));
  try {
    await signIn();
    const now = jest.spyOn(Date, "now").mockReturnValue(60_000);
    act(() => shell().onSelectTab("work-activity"));
    try {
      fireEvent.press(view.getByRole("button", { name: "Resume" }));
      now.mockReturnValue(11 * 60_000);
      fireEvent.press(view.getByRole("button", { name: "Pause" }));
      now.mockReturnValue(31 * 60_000);
      await act(async () => screenProps().resumeWorkLogTimer(timer.id));
      await act(async () => finishReminders(["stale"]));
      expect(timerStorage.cancelWorkLogTimerReminders).toHaveBeenCalledWith(["stale"]);
      expect(screenProps().workLogTimer?.reminderNotificationIds).toEqual(["current"]);
      now.mockReturnValue(51 * 60_000);
      act(() => screenProps().pauseWorkLogTimer());
      expect(screenProps().workLogTimer).toEqual(timer);
    } finally {
      now.mockRestore();
      act(() => shell().onSelectTab("home"));
    }
    act(() => screenProps().openWorkLogFromTimer());
    expect(view.getByLabelText("Minutes").props.value).toBe("42");
    expect(view.getByRole("button", { name: "Task: No task" })).toBeTruthy();
    fireEvent.press(view.getByRole("button", { name: "Cancel" }));
    expect(screenProps().workLogTimer).toEqual(timer);
    act(() => screenProps().openCreateWorkLogEditor(task.id));
    expect(view.getByRole("button", { name: "Task: " + task.title })).toBeTruthy();
    fireEvent.changeText(view.getByLabelText("Minutes"), "1");
    fireEvent.changeText(view.getByLabelText("Notes"), "Separate work");
    const participant = mecoSnapshot.members[1];
    expect(view.queryAllByRole("checkbox", { checked: true })).toHaveLength(0);
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/Add participants before saving/)).toBeTruthy();
    fireEvent.press(view.getByRole("checkbox", { name: participant.name }));
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(screenProps().workLogTimer).toEqual(timer);
    expect(storage.mock.calls.some(([, drafts]) => drafts.some((draft) => draft.payload.hours === 1 / 60 && draft.payload.notes === "Separate work" && draft.payload.participantIds.join() === participant.id))).toBe(true);
    act(() => screenProps().openWorkLogFromTimer());
    fireEvent.changeText(view.getByLabelText("Notes"), "Timed work");
    fireEvent.press(view.getByRole("checkbox", { name: participant.name }));
    fireEvent.changeText(view.getByLabelText("Minutes"), "0.1");
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/at least 1 minute/)).toBeTruthy();
    fireEvent.changeText(view.getByLabelText("Minutes"), "42");
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/Add task before saving/)).toBeTruthy();
    fireEvent.press(view.getByRole("button", { name: "Task: No task" }));
    fireEvent.press(view.getByRole("button", { name: task.title }));
    fireEvent.changeText(view.getByLabelText("Date (YYYY-MM-DD)"), "2026-02-30");
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/a valid date/)).toBeTruthy();
    fireEvent.changeText(view.getByLabelText("Date (YYYY-MM-DD)"), timer.workDate);
    storage.mockRejectedValueOnce(new Error("Storage full"));
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByLabelText("Notes").props.value).toBe("Timed work");
    expect(screenProps().workLogTimer).toEqual(timer);
    expect(timerStorage.clearPersistedWorkLogTimerState).not.toHaveBeenCalled();
    let finish!: () => void;
    const slowWrite = new Promise<void>((resolve) => { finish = resolve; });
    storage.mockReturnValueOnce(slowWrite);
    fireEvent.press(view.getByRole("button", { name: "Create work log" }));
    fireEvent.press(view.getByRole("button", { name: "Cancel" }));
    expect(view.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(screenProps().workLogTimer).toEqual(timer);
    expect(timerStorage.clearPersistedWorkLogTimerState).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(timerStorage.clearPersistedWorkLogTimerState).toHaveBeenCalledTimes(1);
    expect(screenProps().workLogTimer).toBeNull();
    expect(storage.mock.calls.some(([, drafts]) => drafts.some((draft) => draft.id === timer.id && draft.payload.date === timer.workDate && draft.payload.notes === "Timed work"))).toBe(true);

    await act(async () => { taskProps().startTaskTimer!(task.id); });
    expect(screenProps().workLogTimer?.taskId).toBe(task.id);
    const started = screenProps().workLogTimer!.startedAt!;
    const finishAt = jest.spyOn(Date, "now").mockReturnValue(started + 61_000);
    try { act(() => taskProps().openWorkLogFromTimer()); }
    finally { finishAt.mockRestore(); }
    expect(screenProps().workLogTimer?.isPaused).toBe(true);
    expect(view.getByLabelText("Minutes").props.value).toBe("1");
    expect(view.getByRole("button", { name: "Task: " + task.title })).toBeTruthy();
    fireEvent.press(view.getByText("15 min"));
    expect(view.getByLabelText("Minutes").props.value).toBe("15");
  } finally { storage.mockRestore(); view.unmount(); }
});
