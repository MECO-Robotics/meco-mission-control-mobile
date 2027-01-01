import { AppState } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
import { useWorkLogRetry } from "../../screens/worklogs/useWorkLogRetry";
import { uploadPhoto } from "../workLogPhoto";
import { createWorkLogQueue } from "../workLogQueue";
import { enqueuePendingWorkLogDraft, type PendingWorkLogDraft } from "../workLogDraftSync";

jest.mock("../workLogDraftStorage", () => ({ loadPendingWorkLogDrafts: jest.fn(), savePendingWorkLogDrafts: jest.fn() }));
const mockUpload = jest.fn(async () => ({ status: 200 }));
const mockDelete = jest.fn();
jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async () => "a".repeat(64),
}));
jest.mock("expo-file-system", () => ({
  Paths: { document: "file:///docs" },
  Directory: jest.fn(),
  File: jest.fn(() => ({ exists: true, size: 12345, upload: mockUpload, delete: mockDelete })),
}));
const owner = "member@example.test";
const payload = { taskId: "task", date: "2026-09-08", hours: 1, notes: "Original", participantIds: ["member"] };
function setup() {
  let persisted: PendingWorkLogDraft[] = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey: owner }).drafts;
  const storage = { load: jest.fn(async () => structuredClone(persisted)), save: jest.fn(async (_owner: string, drafts: PendingWorkLogDraft[]) => { persisted = structuredClone(drafts); }) };
  return { storage, queue: createWorkLogQueue(owner, storage) };
}

test("offline photo failure requires confirmation, then lost log response reuses the uploaded URL without restarting the task", async () => {
  const { queue, storage } = setup();
  const onUploaded = jest.fn(async () => undefined);
  await queue.ready();
  const queued = queue.getSnapshot();
  const id = queued[0].id;
  const localPhoto = { id: "1".repeat(36), projectId: "robot" };
  await queue.update(current => current.map(draft => ({ ...draft, localPhoto })));
  const photoUrl = "https://photos.test/work.jpg";
  const ticket = { method: "PUT", uploadUrl: "https://upload.test/signed", publicUrl: photoUrl };
  const sign = jest.fn(async (_body: string) => ticket)
    .mockRejectedValueOnce(new Error("Media storage is not configured."))
    .mockRejectedValueOnce(new Error("Transfer interrupted"));
  const post = jest.fn(async (): Promise<{ replayed: boolean }> => { throw new Error("Reply lost"); });
  const sync = () => queue.sync([], post, onUploaded, () => false, String, undefined,
    (photo, _task, active) => uploadPhoto(owner, photo, sign, active));
  await sync();
  expect(queue.getSnapshot()[0]).toMatchObject({ rejected: true, status: "failed", localPhoto });
  await sync();
  expect(sign).toHaveBeenCalledTimes(1);
  expect(post).not.toHaveBeenCalled();
  await queue.update(current => enqueuePendingWorkLogDraft(current, { ...payload, notes: "Repaired" }, new Date(), { ownerKey: owner }).drafts);
  await sync();
  expect(post).not.toHaveBeenCalled();
  const state = AppState.currentState;
  Object.assign(AppState, { currentState: "active" });
  const listener = jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.useFakeTimers();
  try {
    const retry = jest.fn(async () => undefined);
    const view = renderHook((drafts: PendingWorkLogDraft[]) => useWorkLogRetry(drafts, owner, false, retry), { initialProps: queued });
    act(() => { jest.advanceTimersByTime(15000); });
    expect(retry).toHaveBeenCalledTimes(1);
    view.rerender(queue.getSnapshot());
    act(() => { jest.advanceTimersByTime(120000); });
    expect(retry).toHaveBeenCalledTimes(1);
    view.unmount();
  } finally {
    listener.mockRestore();
    Object.assign(AppState, { currentState: state });
    jest.useRealTimers();
  }
  // Retry while an independent task is uploading after the photo failed again.
  await queue.update(current => enqueuePendingWorkLogDraft(current, { ...payload, taskId: "other" }, new Date(), { ownerKey: owner }).drafts);
  post.mockImplementationOnce(async () => {
    await queue.retryFailedPhotos();
    await sync();
    return { replayed: true };
  });
  await queue.retryFailedPhotos();
  await sync();
  expect(JSON.parse(sign.mock.calls[2][0])).toMatchObject({ sizeBytes: 12345, projectId: "robot", contentType: "image/jpeg" });
  expect(mockUpload).toHaveBeenCalledWith(ticket.uploadUrl, {
    httpMethod: "PUT", sessionType: "foreground", headers: { "Content-Type": "image/jpeg" },
  });
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(queue.getSnapshot())).not.toContain(ticket.uploadUrl);
  expect(queue.getSnapshot()[1]).toMatchObject({ id, status: "failed" });
  queue.dispose();
  const reopened = createWorkLogQueue(owner, storage);
  await reopened.ready();
  const sent: string[] = [];
  await reopened.sync([], async (draft) => {
    sent.push(draft.payload.notes);
    if (draft.id !== id) return { replayed: false };
    expect(draft.id).toBe(id);
    expect(draft.payload.photoUrl).toBe(photoUrl);
    expect(draft.localPhoto).toBeUndefined();
    return { replayed: true };
  }, onUploaded, () => false, String);
  expect(reopened.getSnapshot()).toEqual([]);
  expect(sent).toEqual(["Original", "Repaired"]);
  expect(onUploaded).toHaveBeenCalledTimes(1);

  const failed = jest.fn(async () => { throw new Error("Invalid date"); });
  await reopened.update(current => enqueuePendingWorkLogDraft(current, payload, new Date(), { ownerKey: owner }).drafts);
  const reject = () => reopened.sync([], failed, onUploaded, () => false, String, () => true);
  await reject();
  await reject();
  expect(failed).toHaveBeenCalledTimes(1);
  expect(reopened.getSnapshot()[0]).toMatchObject({ status: "failed", rejected: true });
  await reopened.update(current => current.map(draft => ({ ...draft, status: "pending", rejected: undefined })));
  const first = reopened.getSnapshot()[0].id;
  await reopened.update(current => enqueuePendingWorkLogDraft(current, { ...payload, notes: "Follow up" }, new Date(), { ownerKey: owner }).drafts);
  const attempts: string[] = [];
  await reopened.sync([], async draft => {
    attempts.push(draft.payload.notes);
    if (draft.id === first) throw new Error("Reply lost");
  }, onUploaded, () => false, String, undefined, undefined,
  async () => [{ ...payload, id: "saved", submissionId: first }]);
  expect(attempts).toEqual(["Original", "Follow up"]);
  expect(reopened.getSnapshot()).toEqual([]);
});
