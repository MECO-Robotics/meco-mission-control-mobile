import { createWorkLogQueue } from "../workLogQueue";
import { enqueuePendingWorkLogDraft, type PendingWorkLogDraft } from "../workLogDraftSync";

jest.mock("../workLogDraftStorage", () => ({ loadPendingWorkLogDrafts: jest.fn(), savePendingWorkLogDrafts: jest.fn() }));
const owner = "member@example.test";
const payload = { taskId: "task", date: "2026-09-08", hours: 1, notes: "Original", participantIds: ["member"] };
function setup() {
  let persisted: PendingWorkLogDraft[] = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey: owner }).drafts;
  const storage = { load: jest.fn(async () => structuredClone(persisted)), save: jest.fn(async (_owner: string, drafts: PendingWorkLogDraft[]) => { persisted = structuredClone(drafts); }) };
  return { storage, queue: createWorkLogQueue(owner, storage) };
}

test("a reopened queue acknowledges a replay without restarting the task", async () => {
  const { queue, storage } = setup();
  const onUploaded = jest.fn(async () => undefined);
  await queue.ready();
  const id = queue.getSnapshot()[0].id;
  await queue.sync([], async () => { throw new Error("Reply lost"); }, onUploaded, () => false, String);
  expect(queue.getSnapshot()[0]).toMatchObject({ id, status: "failed" });
  queue.dispose();
  const reopened = createWorkLogQueue(owner, storage);
  await reopened.ready();
  await reopened.sync([], async (draft) => {
    expect(draft.id).toBe(id);
    return { replayed: true };
  }, onUploaded, () => false, String);
  expect(reopened.getSnapshot()).toEqual([]);
  expect(onUploaded).not.toHaveBeenCalled();
});
