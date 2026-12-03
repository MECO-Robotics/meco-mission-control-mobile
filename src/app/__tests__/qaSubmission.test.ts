import { createElement, Fragment, type ReactElement } from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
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
jest.mock("../components/WorkspaceShell", () => ({ WorkspaceShell: jest.fn(({ editorModals }) => editorModals) }));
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

test("failed bootstrap keeps a fresh sign-in behind the auth gate until retry succeeds", async () => {
  const view = render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  expect(WorkspaceShell).not.toHaveBeenCalled();
  failRefresh = true;
  await act(async () => { await jest.mocked(LoginScreen).mock.calls.at(-1)![0].signInWithDevBypass(); });
  expect(WorkspaceShell).not.toHaveBeenCalled();
  expect(jest.mocked(LoginScreen).mock.calls.at(-1)![0].authError).toMatch(/workspace/i);
  failRefresh = false;
  await act(async () => { await jest.mocked(LoginScreen).mock.calls.at(-1)![0].signInWithDevBypass(); });
  await waitFor(() => expect(WorkspaceShell).toHaveBeenCalled());
  expect(screenProps().members).toEqual(mecoSnapshot.members);
  view.unmount();
});

const restoredSession = {
    token: "restored-token",
    refreshToken: "refresh-token",
    accessTokenExpiresAt: "2999-01-01T00:00:00.000Z",
    sessionExpiresAt: "2999-01-02T00:00:00.000Z",
    user: { accountId: "account", authProvider: "email", email: "member@mecorobotics.org", name: "Member", picture: null, hostedDomain: "mecorobotics.org" },
    session: { id: "session", createdAt: "2026-01-01T00:00:00.000Z", lastUsedAt: "2026-01-01T00:00:00.000Z" },
    deviceNumber: "123456789012",
} as const;

test("restoring the active session flushes its draft and refresh keeps its credentials", async () => {
  jest.mocked(loadPersistedAuthSession).mockResolvedValue(restoredSession);
  const payload = { date: "2026-12-01", hours: 1, notes: "offline work", taskId: task.id, participantIds: ["ava"] };
  const ownerKey = getWorkLogDraftOwnerKey(resolveApiBaseUrl(), restoredSession.user)!;
  const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey, submissionId: "restored-draft" });
  const load = jest.spyOn(draftStorage, "loadPendingWorkLogDrafts").mockResolvedValue(drafts);
  const save = jest.spyOn(draftStorage, "savePendingWorkLogDrafts").mockResolvedValue();
  const view = render(createElement(App));
  try {
    await waitFor(() => expect(request.mock.calls.some(([, path, init]) => path === "/api/work-logs" &&
      JSON.parse(String(init?.body)).submissionId === "restored-draft")).toBe(true));
    await waitFor(() => expect(save).toHaveBeenCalledWith(ownerKey, []));
    expect(load).toHaveBeenCalledWith(ownerKey);
    request.mockClear();
    await act(async () => { await shell().onRefresh(); });
    const paths = request.mock.calls.map(([, path]) => path);
    expect(paths).toContain("/api/bootstrap");
    expect(paths).not.toContain("/api/auth/config");
    expect(paths).not.toContain("/api/auth/dev-bypass");
    expect(request.mock.calls.find(([, path]) => path === "/api/bootstrap")?.[3]).toBe(restoredSession.token);
  } finally {
    view.unmount();
    load.mockRestore();
    save.mockRestore();
  }
});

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
  request.mockImplementation(async (base, path, init, ...rest) => {
    if (path === "/api/work-logs" && init?.method === "POST") {
      expect(JSON.parse(String(init.body)).submissionId).toBe(id);
      committed = true;
      throw new Error("Connection closed before reply");
    }
    const result = await normal(base, path, init, ...rest);
    if (path !== "/api/bootstrap") return result;
    return { ...result as object, members: [actor], workLogs: committed ? [{
      ...payload, id: "saved", submissionId: id, createdById: actor.id, notes: "Corrected by mentor",
    }] : [] };
  });
  const view = render(createElement(App));
  try {
    await waitFor(() => expect(committed).toBe(true));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith(ownerKey, []));
    expect(screenProps().filteredWorkLogs.map((row) => row.notes)).toEqual(["Corrected by mentor"]);
    expect(screenProps().syncError).toBeNull();
  } finally {
    view.unmount();
    load.mockRestore();
    save.mockRestore();
  }
});

test.each([null, { item: { submissionId: "different" } }])("an unconfirmed response retains the timer draft when bootstrap has no receipt", async (receipt) => {
  jest.mocked(loadPersistedAuthSession).mockResolvedValue(restoredSession);
  const ownerKey = getWorkLogDraftOwnerKey(resolveApiBaseUrl(), restoredSession.user)!;
  const payload = { date: "2026-12-01", hours: 1, notes: "Timed work", taskId: task.id, participantIds: ["ava"] };
  const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey, submissionId: "timer" });
  const load = jest.spyOn(draftStorage, "loadPendingWorkLogDrafts").mockResolvedValue(drafts);
  const save = jest.spyOn(draftStorage, "savePendingWorkLogDrafts").mockResolvedValue();
  const normal = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, ...rest) => path === "/api/work-logs" ? receipt : normal(base, path, ...rest));
  const view = render(createElement(App));
  try {
    await waitFor(() => expect(screenProps().syncError).toContain("did not confirm"));
    expect(save.mock.calls.at(-1)?.[1]).toMatchObject([{ id: "timer", status: "failed" }]);
  } finally {
    view.unmount();
    load.mockRestore();
    save.mockRestore();
  }
});

test("restored sessions do not expose workspace state when bootstrap fails", async () => {
  jest.mocked(loadPersistedAuthSession).mockResolvedValue(restoredSession);
  failRefresh = true;
  const view = render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  expect(WorkspaceShell).not.toHaveBeenCalled();
  failRefresh = false;
  view.unmount();
});

test("QA uses one atomic command, survives bootstrap and retains a failed draft", async () => {
  const view = render(createElement(Fragment, null, createElement(App)));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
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
  expect(reports).toEqual([expect.objectContaining({ status: "submitted", participantIds: [mecoSnapshot.members[1].id], reviewedById: null, reviewedAt: null })]);
  expect(view.queryByRole("button", { name: "Save QA report" })).toBeNull();
  expect(screenProps().qaReports).toEqual(expect.arrayContaining([expect.objectContaining({ id: "persisted-report", notes: "Bearing inspection passed" })]));
  expect(request.mock.calls.filter(([, , init]) => init?.method === "POST").map(([, path]) => path)).toEqual(["/api/qa-reports/submit", "/api/qa-reports/submit"]);
  view.unmount();
  failRefresh = false;
  render(createElement(App));
  await signIn();
  expect(screenProps().qaReports[0].id).toBe("persisted-report");
});

test("reviewing a failed inspection sends the chosen follow-up title and delegates the reviewer stamp to the platform", async () => {
  const view = render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  act(() => jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthEmail("jordan@team7667.org"));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.press(view.getByLabelText("Result: Pass"));
  fireEvent.press(view.getByText("Minor fix"));
  expect(view.queryByLabelText("Follow-up task title")).toBeNull();
  fireEvent.press(view.getByRole("switch", { name: "Mentor approved" }));
  fireEvent.changeText(view.getByLabelText("Follow-up task title"), "Replace loose bearing");
  fireEvent.changeText(view.getByLabelText("Notes"), "Movement beyond tolerance");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(reports).toEqual([expect.objectContaining({
    status: "reviewed", result: "minor-fix", followUpTaskTitle: "Replace loose bearing",
    reviewedById: null, reviewedAt: null,
  })]);
});

test("an in-flight QA report accepts one save and cannot be dismissed and reopened mid-write", async () => {
  let acknowledge!: () => void;
  const pending = new Promise<void>((resolve) => { acknowledge = resolve; });
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, ...rest) => {
    if (path === "/api/qa-reports/submit") await pending;
    return originalRequest(base, path, ...rest);
  });
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.press(view.getByRole("checkbox", { name: mecoSnapshot.members[1].name }));
  fireEvent.changeText(view.getByLabelText("Notes"), "Verify once");
  const save = view.getByRole("button", { name: "Save QA report" });
  fireEvent.press(save);
  fireEvent.press(save);
  fireEvent.press(view.getByRole("button", { name: "Cancel" }));
  expect(view.getByRole("button", { name: "Cancel" })).toBeDisabled();
  expect(request.mock.calls.filter(([, path]) => path === "/api/qa-reports/submit")).toHaveLength(1);
  await act(async () => { acknowledge(); });
  expect(reports).toHaveLength(1);
  expect(view.queryByRole("button", { name: "Save QA report" })).toBeNull();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  expect(view.getByLabelText("Notes").props.value).toBe("");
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

test("a student can retry a subject-only request and its mentor can review it without assigning an unrelated task", async () => {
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
      return { item };
    }
    const response = await originalRequest(base, path, init, ...rest);
    if (path === "/api/qa-reports/submit") {
      const body = JSON.parse(String(init?.body));
      if (body.status === "reviewed") qaRequests = qaRequests.filter((row) => !body.targetRefs.some((ref: { kind: string; id: string }) => ref.kind === "qa-request" && ref.id === row.id));
    }
    return response;
  });
  const workspace = jest.mocked(WorkspaceShell);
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
  } finally {
    workspace.mockImplementation(({ editorModals }) => createElement(Fragment, null, editorModals));
  }
});

test("a reviewer can assign the missing project on a taskless QA request", async () => {
  qaRequests = [{ id: "unscoped", projectId: "", targetRefs: [], subject: "Inspect harness",
    requestedById: "ava", mentorId: "jordan", createdAt: "2026-12-02T12:00:00Z", status: "requested" }];
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor("", "unscoped"));
  fireEvent.changeText(view.getByLabelText("Notes"), "Harness inspected");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(reports).toHaveLength(0);
  expect(view.getByText("Add a project before saving this QA report.")).toBeTruthy();
  fireEvent.press(view.getByLabelText("Project: Select project"));
  fireEvent.press(view.getByText("Training"));
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(reports).toEqual([expect.objectContaining({ projectId: "training-project", targetRefs: [{ kind: "qa-request", id: "unscoped" }] })]);
});

test.each(["complete", "cancelled"] as const)("QA without an active request does not inherit %s request context", async (status) => {
  const historical = {
    id: `historical-${status}`, projectId: task.projectId, targetRefs: [{ kind: "task" as const, id: task.id }],
    subject: "Old QA cycle", requestedById: "historical-requester", mentorId: "historical-mentor", createdAt: "2026-01-01", status,
  };
  qaRequests = [historical];
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.press(view.getByRole("checkbox", { name: mecoSnapshot.members[1].name }));
  fireEvent.changeText(view.getByLabelText("Notes"), "New QA cycle without a request");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  const payload = JSON.parse(String(request.mock.calls.find(([, path]) => path === "/api/qa-reports/submit")?.[2]?.body));
  expect(payload).toMatchObject({ targetRefs: [{ kind: "task", id: task.id }], mentorId: null });
  expect(payload.requestedById).not.toBe("historical-requester");
  view.unmount();
});

test("QA fallback selects an active request after historical records", async () => {
  qaRequests = [
    { id: "old-complete", projectId: task.projectId, targetRefs: [{ kind: "task", id: task.id }], subject: "Old", requestedById: "ava", mentorId: "jordan", createdAt: "2026-01-01", status: "complete" },
    { id: "current-request", projectId: task.projectId, targetRefs: [{ kind: "task", id: task.id }], subject: "Current", requestedById: "lucas", mentorId: "riley", createdAt: "2026-02-01", status: "requested" },
  ];
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.changeText(view.getByLabelText("Notes"), "Current QA cycle");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  const payload = JSON.parse(String(request.mock.calls.find(([, path]) => path === "/api/qa-reports/submit")?.[2]?.body));
  expect(payload).toMatchObject({ targetRefs: [{ kind: "task", id: task.id }, { kind: "qa-request", id: "current-request" }], mentorId: "riley", requestedById: "lucas", participantIds: ["lucas"] });
  view.unmount();
});

test("stale selected QA request does not inherit context or switch to another request", async () => {
  qaRequests = [
    { id: "selected-cancelled", projectId: task.projectId, targetRefs: [{ kind: "task", id: task.id }], subject: "Old", requestedById: "ava", mentorId: "jordan", createdAt: "2026-01-01", status: "cancelled" },
    { id: "other-active", projectId: task.projectId, targetRefs: [{ kind: "task", id: task.id }], subject: "Current", requestedById: "lucas", mentorId: "riley", createdAt: "2026-02-01", status: "requested" },
  ];
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id, "selected-cancelled"));
  fireEvent.changeText(view.getByLabelText("Notes"), "Unlinked QA cycle");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(view.getByText(/This QA request is no longer active/)).toBeTruthy();
  expect(request.mock.calls.some(([, path]) => path === "/api/qa-reports/submit")).toBe(false);
  view.unmount();
});

test("selected QA request for another task is not attached", async () => {
  qaRequests = [
    { id: "wrong-task-request", projectId: task.projectId, targetRefs: [{ kind: "task", id: "another-task" }], subject: "Other task", requestedById: "ava", mentorId: "jordan", createdAt: "2026-02-01", status: "requested" },
  ];
  const view = render(createElement(App));
  await signIn();
  act(() => screenProps().openCreateQaReportEditor(task.id, "wrong-task-request"));
  fireEvent.changeText(view.getByLabelText("Notes"), "QA without the unrelated request");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Save QA report" })));
  expect(view.getByText(/This QA request is no longer active/)).toBeTruthy();
  expect(request.mock.calls.some(([, path]) => path === "/api/qa-reports/submit")).toBe(false);
  view.unmount();
});

test("refreshing the workspace retains the active timer and open editor draft", async () => {
  const view = render(createElement(App));
  await signIn();
  await act(async () => { screenProps().startWorkLogTimer(); });
  const timerId = screenProps().workLogTimer?.id;
  expect(timerId).toBeTruthy();
  act(() => screenProps().openCreateQaReportEditor(task.id));
  fireEvent.changeText(view.getByLabelText("Notes"), "Inspection draft in progress");
  await act(async () => { shell().onRefresh(); });
  expect(screenProps().workLogTimer?.id).toBe(timerId);
  expect(view.getByLabelText("Notes").props.value).toBe("Inspection draft in progress");
});

test("Kanban and purchase filters survive real tab unmounts and workspace refresh", async () => {
  const workspace = jest.mocked(WorkspaceShell);
  workspace.mockImplementation(({ activeTabContent, editorModals }) => createElement(Fragment, null, activeTabContent, editorModals));
  try {
    const view = render(createElement(App));
    await signIn();
    act(() => screenProps().setActiveTab("work-tasks"));
    fireEvent.press(view.getByText("Filters"));
    fireEvent.changeText(view.getByPlaceholderText("Search tasks"), "Steel");
    act(() => screenProps().setActiveTab("resources-purchases"));
    fireEvent.press(view.getByText("Filters"));
    fireEvent.changeText(view.getByPlaceholderText("Search purchasing"), "Bolts");
    act(() => screenProps().setActiveTab("work-tasks"));
    fireEvent.press(view.getByText("Filters"));
    expect(view.getByPlaceholderText("Search tasks").props.value).toBe("Steel");
    await act(async () => { shell().onRefresh(); });
    expect(view.getByPlaceholderText("Search tasks").props.value).toBe("Steel");
    act(() => screenProps().setActiveTab("resources-purchases"));
    fireEvent.press(view.getByText("Filters"));
    expect(view.getByPlaceholderText("Search purchasing").props.value).toBe("Bolts");
  } finally {
    workspace.mockImplementation(({ editorModals }) => createElement(Fragment, null, editorModals));
  }
});

test("materials and parts filters survive screen unmounts and refreshed collections", async () => {
  const workspace = jest.mocked(WorkspaceShell);
  workspace.mockImplementation(({ activeTabContent, editorModals }) => createElement(Fragment, null, activeTabContent, editorModals));
  try {
    const view = render(createElement(App));
    await signIn();
    act(() => screenProps().setActiveTab("resources-materials"));
    fireEvent.changeText(view.getByLabelText("Search materials"), "Steel");
    act(() => screenProps().materialsBrowse.updateFilters({ category: "metal", stock: "low" }));
    act(() => screenProps().setActiveTab("resources-parts"));
    fireEvent.changeText(view.getByLabelText("Search parts"), "Plate");
    act(() => screenProps().partsBrowse.updateFilters({ subsystemId: "drive", status: "available" }));
    act(() => screenProps().setActiveTab("resources-materials"));
    expect(view.getByLabelText("Search materials").props.value).toBe("Steel");
    await act(async () => { shell().onRefresh(); });
    expect(screenProps().materialsBrowse.filters).toEqual({ search: "Steel", category: "metal", stock: "low" });
    act(() => screenProps().setActiveTab("resources-parts"));
    expect(view.getByLabelText("Search parts").props.value).toBe("Plate");
    expect(screenProps().partsBrowse.filters).toEqual({ search: "Plate", subsystemId: "drive", status: "available" });
  } finally {
    workspace.mockImplementation(({ editorModals }) => createElement(Fragment, null, editorModals));
  }
});

test("subsystem search and expansion survive rendered tab navigation and refresh", async () => {
  const workspace = jest.mocked(WorkspaceShell);
  workspace.mockImplementation(({ activeTabContent, editorModals }) => createElement(Fragment, null, activeTabContent, editorModals));
  try {
    const view = render(createElement(App));
    await signIn();
    act(() => screenProps().setActiveTab("resources-structure"));
    const selected = screenProps().subsystemBrowse.rows.find((row) => row.isExpanded)!.subsystem;
    fireEvent.changeText(view.getByLabelText("Search subsystems"), selected.name);
    expect(view.getByText("HIDE")).toBeTruthy();
    fireEvent.press(view.getByText(selected.name));
    expect(view.queryByText("HIDE")).toBeNull();
    act(() => screenProps().setActiveTab("resources-parts"));
    act(() => screenProps().setActiveTab("resources-structure"));
    expect(view.getByLabelText("Search subsystems").props.value).toBe(selected.name);
    await act(async () => { shell().onRefresh(); });
    expect(view.queryByText("HIDE")).toBeNull();
    fireEvent.press(view.getByText(selected.name));
    fireEvent.changeText(view.getByLabelText("Search subsystems"), "no matching subsystem");
    expect(view.getByText("No subsystems match the current search.")).toBeTruthy();
    fireEvent.changeText(view.getByLabelText("Search subsystems"), selected.name);
    expect(view.getByText("HIDE")).toBeTruthy();
    await act(async () => { shell().onRefresh(); });
    expect(view.getByText("HIDE")).toBeTruthy();
  } finally {
    workspace.mockImplementation(({ editorModals }) => createElement(Fragment, null, editorModals));
  }
});

test("accepted milestone creation closes its draft when bootstrap refresh fails", async () => {
  const view = render(createElement(App));
  await signIn();
  act(() => taskProps().openCreateMilestoneEditor());
  fireEvent.changeText(view.getByLabelText("Title"), "Inspection deadline");
  failRefresh = true;
  await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create milestone" })); });
  expect(request.mock.calls.filter(([, path, init]) => path === "/api/milestones" && init?.method === "POST")).toHaveLength(1);
  expect(view.queryByRole("button", { name: "Create milestone" })).toBeNull();
  expect(shell().syncError).toContain("Saved. Workspace refresh failed:");
});

test("mixed deadline shift outcomes reconcile persisted dates after every request settles", async () => {
  const secondTask = { ...task, id: "second-task", dueDate: "2026-10-12" };
  let firstDueDate = "2026-10-10";
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, init, ...rest) => {
    if (path === "/api/bootstrap") return { ...mecoSnapshot, tasks: [{ ...task, dueDate: firstDueDate }, secondTask], reports: [], taskDependencies: [] };
    if (path === `/api/tasks/${task.id}` && init?.method === "PATCH") { firstDueDate = JSON.parse(String(init.body)).dueDate; return {}; }
    if (path === "/api/tasks/second-task" && init?.method === "PATCH") throw new Error("Second task rejected");
    return originalRequest(base, path, init, ...rest);
  });
  render(createElement(App));
  await signIn();
  await act(async () => { await screenProps().shiftTaskDueDates(screenProps().tasks, 1); });
  expect(screenProps().tasks.map(({ dueDate }) => dueDate)).toEqual(["2026-10-11", "2026-10-12"]);
  expect(shell().syncError).toBe("Second task rejected");
});

test("a successful old-session bootstrap cannot overwrite the newly signed-in workspace", async () => {
  render(createElement(App));
  await signIn();
  let respond!: (payload: unknown) => void;
  const originalRequest = request.getMockImplementation()!;
  let delayNextBootstrap = true;
  request.mockImplementation((base, path, ...rest) => {
    if (path === "/api/bootstrap" && delayNextBootstrap) {
      delayNextBootstrap = false;
      return new Promise((resolve) => { respond = resolve; });
    }
    return originalRequest(base, path, ...rest);
  });
  let refreshing!: Promise<void>;
  act(() => { refreshing = shell().onRefresh() as unknown as Promise<void>; });
  await waitFor(() => expect(respond).toBeDefined());
  await act(async () => { await shell().onSignOut(); });
  await signIn();
  await act(async () => { respond({ ...mecoSnapshot, tasks: [{ ...task, id: "stale-task" }] }); await refreshing; });
  expect(screenProps().tasks).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "stale-task" })]));
});

test("accepted creation followed by authentication rejection clears the create draft", async () => {
  const view = render(createElement(App));
  await signIn();
  act(() => taskProps().openCreateMilestoneEditor());
  fireEvent.changeText(view.getByLabelText("Title"), "Saved before expiry");
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => {
    if (path === "/api/bootstrap") return Promise.reject(new ApiRequestError("expired", 401, null));
    return originalRequest(base, path, ...rest);
  });
  await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create milestone" })); });
  expect(view.queryByRole("button", { name: "Create milestone" })).toBeNull();
  request.mockImplementation(originalRequest);
  await signIn();
  expect(view.queryByRole("button", { name: "Create milestone" })).toBeNull();
  expect(request.mock.calls.filter(([, path, init]) => path === "/api/milestones" && init?.method === "POST")).toHaveLength(1);
});

test("late email verification cannot supersede a newer sign-in", async () => {
  render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  act(() => { jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthEmail("member@mecorobotics.org"); jest.mocked(LoginScreen).mock.calls.at(-1)![0].setHasRequestedEmailCode(true); jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthCode("123456"); });
  let respond!: (session: unknown) => void;
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => path === "/api/auth/mobile/email/verify"
    ? new Promise((resolve) => { respond = resolve; }) : originalRequest(base, path, ...rest));
  let verifying!: Promise<void>;
  act(() => { verifying = jest.mocked(LoginScreen).mock.calls.at(-1)![0].signInWithEmail() as unknown as Promise<void>; });
  await waitFor(() => expect(respond).toBeDefined());
  await signIn();
  await act(async () => { respond({ token: "old-email-token", user: { accountId: "old-account" } }); await verifying; });
  expect(request.mock.calls.filter(([, path]) => path === "/api/bootstrap")).toHaveLength(1);
});

test("task QA requests persist through refresh and remount using one atomic command", async () => {
  let persistedTask: typeof task = { ...task, status: "in-progress" };
  const qaRequests: object[] = [];
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, init, ...rest) => {
    if (path === "/api/bootstrap") return { ...mecoSnapshot, tasks: [persistedTask], qaRequests, reports: [], taskDependencies: [] };
    if (path === "/api/qa-requests") {
      const item = { id: "persisted-qa-request", projectId: persistedTask.projectId, ...JSON.parse(String(init?.body)), requestedById: "ava", status: "requested", createdAt: "2026-10-10" };
      qaRequests.push(item);
      persistedTask = { ...persistedTask, status: "waiting-for-qa" };
      return { item, task: persistedTask };
    }
    return originalRequest(base, path, init, ...rest);
  });
  const view = render(createElement(App));
  await signIn();
  await act(async () => { await taskProps().requestTaskQa(screenProps().tasks[0]); });
  expect(screenProps().qaRequests).toEqual(expect.arrayContaining([expect.objectContaining({ id: "persisted-qa-request" })]));
  expect(screenProps().tasks[0].status).toBe("waiting-for-qa");
  expect(request.mock.calls.filter(([, , init]) => init?.method === "POST").map(([, path]) => path)).toEqual(["/api/qa-requests"]);
  expect(request.mock.calls.some(([, path, init]) => path.startsWith("/api/tasks/") && init?.method === "PATCH")).toBe(false);
  view.unmount();
  render(createElement(App));
  await signIn();
  expect(screenProps().qaRequests[0].id).toBe("persisted-qa-request");
});

test("failed task start keeps the authoritative task status and leaves the work-log editor closed", async () => {
  const readyTask = { ...task, ownerId: "ava", status: "not-started" as const };
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, init, ...rest) => {
    if (path === "/api/bootstrap") return { ...mecoSnapshot, tasks: [readyTask], reports: [], taskDependencies: [] };
    if (path.startsWith("/api/tasks/") && init?.method === "PATCH") throw new Error("Start rejected");
    return originalRequest(base, path, init, ...rest);
  });
  const view = render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  act(() => jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthEmail("ava@team7667.org"));
  await signIn();
  await act(async () => { await taskProps().startTask(screenProps().tasks[0]); });
  expect(request.mock.calls.some(([, path, init]) => path === `/api/tasks/${task.id}` && init?.method === "PATCH")).toBe(true);
  expect(screenProps().tasks[0].status).toBe("not-started");
  expect(view.queryByRole("button", { name: "Save work log" })).toBeNull();
});

test("late remote dev sign-in cannot supersede a newer local sign-in", async () => {
  jest.mocked(isLocalDevAuthBypassEnabled).mockReturnValue(false);
  let respond!: (session: unknown) => void;
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => {
    if (path === "/api/auth/config") return Promise.resolve({ enabled: false, devBypassAvailable: true, hostedDomain: "mecorobotics.org", emailEnabled: true });
    if (path === "/api/auth/dev-bypass") return new Promise((resolve) => { respond = resolve; });
    return originalRequest(base, path, ...rest);
  });
  render(createElement(App));
  await waitFor(() => expect(LoginScreen).toHaveBeenCalled());
  let signingIn!: Promise<void>;
  act(() => { signingIn = jest.mocked(LoginScreen).mock.calls.at(-1)![0].signInWithDevBypass() as unknown as Promise<void>; });
  await waitFor(() => expect(respond).toBeDefined());
  jest.mocked(isLocalDevAuthBypassEnabled).mockReturnValue(true);
  act(() => jest.mocked(LoginScreen).mock.calls.at(-1)![0].setAuthEmail("new@mecorobotics.org"));
  await signIn();
  await act(async () => { respond({ token: "old-dev-token", user: { accountId: "old-account" } }); await signingIn; });
  expect(request.mock.calls.filter(([, path]) => path === "/api/bootstrap")).toHaveLength(1);
});

test.each([false, true])("older bootstrap cannot overwrite a newer accepted mutation snapshot (failure=%s)", async (fails) => {
  render(createElement(App));
  await signIn();
  let respondOld!: (payload: unknown) => void;
  let rejectOld!: (error: Error) => void;
  let delayNextBootstrap = true;
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => {
    if (path === "/api/bootstrap") {
      if (delayNextBootstrap) {
        delayNextBootstrap = false;
        return new Promise((resolve, reject) => { respondOld = resolve; rejectOld = reject; });
      }
      return Promise.resolve({ ...mecoSnapshot, tasks: [{ ...task, title: "Newly saved task" }], reports: [], taskDependencies: [] });
    }
    return originalRequest(base, path, ...rest);
  });
  let oldRefresh!: Promise<void>;
  act(() => { oldRefresh = shell().onRefresh() as unknown as Promise<void>; });
  await waitFor(() => expect(respondOld).toBeDefined());
  await act(async () => { await screenProps().mutate(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ title: "Newly saved task" }) }); });
  expect(screenProps().tasks[0].title).toBe("Newly saved task");
  await act(async () => {
    if (fails) rejectOld(new Error("Obsolete refresh failure"));
    else respondOld({ ...mecoSnapshot, tasks: [task], reports: [], taskDependencies: [] });
    await oldRefresh;
  });
  expect(screenProps().tasks[0].title).toBe("Newly saved task");
  expect(shell().syncError).toBeNull();
});

test("an acknowledged QA request from the signed-out session cannot enter the current workspace", async () => {
  render(createElement(App));
  await signIn();
  let acknowledge!: (value: unknown) => void;
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => path === "/api/qa-requests"
    ? new Promise((resolve) => { acknowledge = resolve; })
    : originalRequest(base, path, ...rest));
  const input = { subject: "Review in previous session", mentorId: null, projectId: task.projectId, targetRefs: [] };
  let saving!: Promise<boolean>;
  act(() => { saving = screenProps().createQaRequest(input); });
  await waitFor(() => expect(acknowledge).toBeDefined());
  await act(async () => { await shell().onSignOut(); });
  await signIn();
  await act(async () => {
    acknowledge({ item: { ...input, id: "previous-session-request", status: "requested" } });
    expect(await saving).toBe(false);
  });
  expect(screenProps().qaRequests).toEqual([]);
});

test("a captured old-session mutation callback cannot issue a request after a new sign-in", async () => {
  render(createElement(App));
  await signIn();
  const oldMutation = screenProps().mutate;
  await act(async () => { await shell().onSignOut(); });
  await signIn();
  const before = request.mock.calls.length;
  await act(async () => { expect(await oldMutation("/api/tasks/stale-task", { method: "PATCH", body: "{}" })).toBe(false); });
  expect(request.mock.calls).toHaveLength(before);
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
  expect(taskProps().signedInMember?.id).toBe("ava");
});

test.each(["maya", "inactive-mentor", null, "preferred-mentor", "cross-season-mentor"])("QA selection skips admins and inactive assigned mentors (%s)", async (assignedMentor) => {
  const admin = mecoSnapshot.members.find((member) => member.role === "admin")!;
  const mentor = mecoSnapshot.members.find((member) => member.role === "mentor")!;
  const preferred = { ...mentor, id: "preferred-mentor" };
  const projectSeasonId = mecoSnapshot.projects.find((project) => project.id === task.projectId)!.seasonId;
  const crossSeasonPreferred = { ...mentor, id: "cross-season-mentor", seasonId: "past-season", activeSeasonIds: [projectSeasonId] };
  const inactive = { ...mentor, id: "inactive-mentor", seasonId: "past-season", activeSeasonIds: ["past-season"] };
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => path === "/api/bootstrap"
    ? Promise.resolve({ ...mecoSnapshot, members: [admin, inactive, mentor, preferred, crossSeasonPreferred], tasks: [{ ...task, status: "in-progress", mentorId: assignedMentor }], reports: [], taskDependencies: [] })
    : originalRequest(base, path, ...rest));
  render(createElement(App));
  await signIn();
  await act(async () => { await taskProps().requestTaskQa(screenProps().tasks[0]); });
  const create = request.mock.calls.find(([, path, init]) => path === "/api/qa-requests" && init?.method === "POST");
  const assignedMentorIsActive = assignedMentor === preferred.id || assignedMentor === crossSeasonPreferred.id;
  expect(JSON.parse(String(create?.[2]?.body)).mentorId).toBe(assignedMentorIsActive ? assignedMentor : mentor.id);
});

test("QA selection reports missing eligible mentors without issuing a write", async () => {
  const admin = mecoSnapshot.members.find((member) => member.role === "admin")!;
  const mentor = mecoSnapshot.members.find((member) => member.role === "mentor")!;
  const inactive = { ...mentor, seasonId: "past-season", activeSeasonIds: ["past-season"] };
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => path === "/api/bootstrap"
    ? Promise.resolve({ ...mecoSnapshot, members: [admin, inactive], tasks: [{ ...task, status: "in-progress", mentorId: inactive.id }], reports: [], taskDependencies: [] })
    : originalRequest(base, path, ...rest));
  render(createElement(App));
  await signIn();
  await act(async () => { await taskProps().requestTaskQa(screenProps().tasks[0]); });
  expect(request.mock.calls.some(([, path, init]) => path === "/api/qa-requests" && init?.method === "POST")).toBe(false);
  expect(shell().syncError).toBe("Assign an active mentor in this task's season before requesting QA.");
  expect(screenProps().tasks[0].status).toBe("in-progress");
});

test("task editor owner and mentor options follow the selected project's season", async () => {
  const projectSeasonId = mecoSnapshot.projects.find((project) => project.id === task.projectId)!.seasonId;
  const student = mecoSnapshot.members.find((member) => member.role === "student")!;
  const mentor = mecoSnapshot.members.find((member) => member.role === "mentor")!;
  const members = [
    { ...student, id: "past-student", name: "Past-season student", seasonId: "past-season", activeSeasonIds: ["past-season"] },
    { ...student, id: "current-student", name: "Current-season student", seasonId: projectSeasonId, activeSeasonIds: [projectSeasonId] },
    { ...student, id: "active-student", name: "Active cross-season student", seasonId: "past-season", activeSeasonIds: [projectSeasonId] },
    { ...mentor, id: "past-mentor", name: "Past-season mentor", seasonId: "past-season", activeSeasonIds: ["past-season"] },
    { ...mentor, id: "current-mentor", name: "Current-season mentor", seasonId: projectSeasonId, activeSeasonIds: [projectSeasonId] },
    { ...mentor, id: "active-mentor", name: "Active cross-season mentor", seasonId: "past-season", activeSeasonIds: [projectSeasonId] },
  ];
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation((base, path, ...rest) => path === "/api/bootstrap"
    ? originalRequest(base, path, ...rest).then((snapshot) => ({ ...snapshot as object, members }))
    : originalRequest(base, path, ...rest));

  const view = render(createElement(App));
  await signIn();
  act(() => taskProps().openCreateTaskEditor());

  fireEvent.press(view.getByLabelText("Owner: Current-season student"));
  expect(view.getByText("Active cross-season student")).toBeTruthy();
  expect(view.queryByText("Past-season student")).toBeNull();
  fireEvent.press(view.getByText("Active cross-season student"));
  fireEvent.press(view.getByLabelText("Mentor: Current-season mentor"));
  expect(view.getByText("Active cross-season mentor")).toBeTruthy();
  expect(view.queryByText("Past-season mentor")).toBeNull();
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

test("timeline distinguishes active, archived and all task selections", async () => {
  const originalRequest = request.getMockImplementation()!;
  request.mockImplementation(async (base, path, ...rest) => {
    const response = await originalRequest(base, path, ...rest);
    return path === "/api/bootstrap" ? { ...response as object, tasks: [task, { ...task, id: "completed", status: "complete" }] } : response;
  });
  render(createElement(App)); await signIn();
  expect(taskProps().timelineTasks.map((item) => item.id)).toEqual([task.id]);
  act(() => taskProps().queue.setFilter("taskArchiveFilter", "archived"));
  expect(taskProps().timelineTasks.map((item) => item.id)).toEqual(["completed"]);
  act(() => taskProps().queue.setFilter("taskArchiveFilter", "all"));
  expect(taskProps().timelineTasks).toHaveLength(2);
});

test("purchase actions send the approval decision and next order state", async () => {
  const view = render(createElement(App));
  await signIn();
  const item = mecoSnapshot.purchaseItems[0];
  for (const approved of [true, false]) {
    await act(async () => { await screenProps().approvePurchaseItem(item, approved); });
    expect(request.mock.calls).toContainEqual(expect.arrayContaining([
      `/api/purchases/${item.id}/approval`, expect.objectContaining({ method: "PUT", body: JSON.stringify({ approvalStatus: approved ? "approved" : "rejected" }) }),
    ]));
  }
  for (const orderStatus of ["ordered", "shipped", "delivered"] as const) {
    await act(async () => { await screenProps().transitionPurchaseItem(item, orderStatus); });
    expect(request.mock.calls).toContainEqual(expect.arrayContaining([
      `/api/purchases/${item.id}/transition`, expect.objectContaining({ method: "POST", body: JSON.stringify({ orderStatus }) }),
    ]));
  }
  view.unmount();
});

test("timer survives cancellation and local save failures until its own work log is durable", async () => {
  const timer = { id: "paused-timer", elapsedMs: 42 * 60_000, startedAt: null, isPaused: true, reminderNotificationIds: [] };
  jest.mocked(timerStorage.restorePersistedWorkLogTimerReminder).mockResolvedValueOnce(timer);
  const storage = jest.spyOn(draftStorage, "savePendingWorkLogDrafts").mockResolvedValue();
  const view = render(createElement(App));
  try {
    await signIn();
    act(() => screenProps().openWorkLogFromTimer());
    expect(view.getByLabelText("Hours").props.value).toBe("0.7");
    expect(view.getByRole("button", { name: "Task: No task" })).toBeTruthy();
    fireEvent.press(view.getByRole("button", { name: "Cancel" }));
    expect(screenProps().workLogTimer).toEqual(timer);
    act(() => screenProps().openCreateWorkLogEditor(task.id));
    expect(view.getByRole("button", { name: "Task: " + task.title })).toBeTruthy();
    fireEvent.changeText(view.getByLabelText("Hours"), "1");
    fireEvent.changeText(view.getByLabelText("Notes"), "Separate work");
    const participant = mecoSnapshot.members[1];
    expect(view.queryAllByRole("checkbox", { checked: true })).toHaveLength(0);
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/Add participants before saving/)).toBeTruthy();
    fireEvent.press(view.getByRole("checkbox", { name: participant.name }));
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(screenProps().workLogTimer).toEqual(timer);
    expect(storage.mock.calls.some(([, drafts]) => drafts.some((draft) => draft.payload.notes === "Separate work" && draft.payload.participantIds.join() === participant.id))).toBe(true);
    act(() => screenProps().openWorkLogFromTimer());
    fireEvent.changeText(view.getByLabelText("Notes"), "Timed work");
    fireEvent.press(view.getByRole("checkbox", { name: participant.name }));
    fireEvent.changeText(view.getByLabelText("Hours"), "0.1");
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/at least 0.5 hours/)).toBeTruthy();
    fireEvent.changeText(view.getByLabelText("Hours"), "0.7");
    await act(async () => { fireEvent.press(view.getByRole("button", { name: "Create work log" })); });
    expect(view.getByText(/Add task before saving/)).toBeTruthy();
    fireEvent.press(view.getByRole("button", { name: "Task: No task" }));
    fireEvent.press(view.getByRole("button", { name: task.title }));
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
    expect(storage.mock.calls.some(([, drafts]) => drafts.some((draft) => draft.id === timer.id && draft.payload.notes === "Timed work"))).toBe(true);
  } finally { storage.mockRestore(); view.unmount(); }
});

test("a paused timer can be kept or discarded before starting another without submitting a log", async () => {
  const workspace = jest.mocked(WorkspaceShell);
  workspace.mockImplementation(({ activeTabContent, editorModals }) => createElement(Fragment, null, activeTabContent, editorModals));
  const storage = jest.spyOn(draftStorage, "savePendingWorkLogDrafts").mockResolvedValue();
  const view = render(createElement(App));
  try {
    await signIn();
    act(() => screenProps().setActiveTab("work-activity"));
    fireEvent.press(view.getByText("Add"));
    await act(async () => { fireEvent.press(view.getByText("Start Timer")); });
    const firstId = screenProps().workLogTimer!.id;
    expect(view.queryByText("Discard timer")).toBeNull();
    fireEvent.press(view.getByText("Pause"));
    const paused = screenProps().workLogTimer;
    jest.mocked(timerStorage.clearPersistedWorkLogTimerState).mockClear();
    fireEvent.press(view.getByText("Discard timer"));
    fireEvent.press(view.getByText("Keep timer"));
    expect(screenProps().workLogTimer).toEqual(paused);
    expect(timerStorage.clearPersistedWorkLogTimerState).not.toHaveBeenCalled();
    fireEvent.press(view.getByText("Discard timer"));
    jest.mocked(timerStorage.cancelWorkLogTimerReminders).mockClear();
    fireEvent.press(view.getByText("Confirm discard"));
    expect(timerStorage.cancelWorkLogTimerReminders).toHaveBeenCalledWith(expect.any(String), paused!.reminderNotificationIds);
    expect(screenProps().workLogTimer).toBeNull();
    expect(timerStorage.clearPersistedWorkLogTimerState).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByText("Add"));
    await act(async () => { fireEvent.press(view.getByText("Start Timer")); });
    expect(screenProps().workLogTimer?.id).not.toBe(firstId);
    expect(screenProps().workLogTimer?.isPaused).toBe(false);
    expect(storage.mock.calls.some(([, drafts]) => drafts.length > 0)).toBe(false);
    expect(request.mock.calls.filter(([, path, init]) => path === "/api/work-logs" && init?.method === "POST")).toHaveLength(0);
  } finally {
    storage.mockRestore();
    view.unmount();
    workspace.mockImplementation(({ editorModals }) => createElement(Fragment, null, editorModals));
  }
});
