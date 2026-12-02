import { getWorkLogDraftOwnerKey } from "../../app/appModel";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import {
  enqueuePendingWorkLogDraft,
  isRecordedWorkLog,
  submittedByMember,
  markPendingWorkLogDraftFailed,
  markPendingWorkLogDraftSyncing,
  reconcilePendingWorkLogDrafts,
  removePendingWorkLogDraft,
} from "../workLogDraftSync";
import {
  loadPendingWorkLogDrafts,
  savePendingWorkLogDrafts,
} from "../workLogDraftStorage";
import type { WorkLog } from "../../types/domain";

jest.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();

  return {
    __store: store,
    getItem: jest.fn((key: string) => Promise.resolve(store.get(key) ?? null)),
    getAllKeys: jest.fn(() => Promise.resolve([...store.keys()])),
    multiGet: jest.fn((keys: string[]) =>
      Promise.resolve(keys.map((key) => [key, store.get(key) ?? null])),
    ),
    multiRemove: jest.fn((keys: string[]) => {
      keys.forEach((key) => store.delete(key));
      return Promise.resolve();
    }),
    removeItem: jest.fn((key: string) => {
      store.delete(key);
      return Promise.resolve();
    }),
    setItem: jest.fn((key: string, value: string) => {
      store.set(key, value);
      return Promise.resolve();
    }),
  };
});

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: jest.fn((_: string, value: string) =>
    Promise.resolve([...value].map((character) => character.charCodeAt(0).toString(16)).join("")),
  ),
  getRandomBytesAsync: jest.fn((length: number) =>
    Promise.resolve(Uint8Array.from({ length }, (_, index) => (index + 1) % 256)),
  ),
}));

jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  function valid(key: string) {
    if (!/^[\w.-]+$/.test(key)) throw new Error("Invalid SecureStore key");
    return key;
  }
  return {
    __store: store,
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "WHEN_UNLOCKED_THIS_DEVICE_ONLY",
    getItemAsync: jest.fn((key: string) => Promise.resolve(store.get(valid(key)) ?? null)),
    setItemAsync: jest.fn((key: string, value: string) => {
      store.set(valid(key), value);
      return Promise.resolve();
    }),
  };
});

const payload = {
  taskId: "swerve-sensor-bundle",
  date: "2026-04-23",
  hours: 1.5,
  participantIds: ["lucas", "priya"],
  notes: "Route test work log",
};

const storage = AsyncStorage as typeof AsyncStorage & {
  __store: Map<string, string>;
};
const secureStorage = SecureStore as typeof SecureStore & {
  __store: Map<string, string>;
};
const ownerKey = "alex@mecorobotics.org";

describe("offline work log draft sync queue", () => {
  beforeEach(() => {
    storage.__store.clear();
    secureStorage.__store.clear();
    jest.clearAllMocks();
    let nonceSequence = 0;
    jest.mocked(Crypto.getRandomBytesAsync).mockImplementation(async (length) => Uint8Array.from({ length }, (_, index) => (index + ++nonceSequence) % 256));
    jest.spyOn(Math, "random").mockReturnValue(0.123456);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("creates a pending draft for an offline work log submission", () => {
    const result = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
    );

    expect(result.didCreate).toBe(true);
    expect(result.draft).toMatchObject({
      attemptCount: 0,
      createdAt: "2026-04-23T18:00:00.000Z",
      id: "work-log-draft-1776967200000-4fzyo8",
      payload,
      status: "pending",
      updatedAt: "2026-04-23T18:00:00.000Z",
    });
  });

  it("creates an attempted failed draft for an uncertain server submission", () => {
    const result = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
      {
        attemptCount: 1,
        error: "Network unavailable.",
        status: "failed",
      },
    );

    expect(result.didCreate).toBe(true);
    expect(result.draft).toMatchObject({
      attemptCount: 1,
      error: "Network unavailable.",
      status: "failed",
    });
  });

  it("opens only drafts for the current endpoint and immutable account after upgrade", async () => {
    const a = getWorkLogDraftOwnerKey("https://pm.example/team-A", { accountId: "A1" })!;
    const b = getWorkLogDraftOwnerKey("https://pm.example/team-a", { accountId: "A1" })!;
    const other = getWorkLogDraftOwnerKey("https://pm.example/team-A", { accountId: "a1" })!;
    await savePendingWorkLogDrafts(ownerKey, enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey }).drafts);
    await expect(loadPendingWorkLogDrafts(a)).resolves.toEqual([]);
    const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey: a });
    await savePendingWorkLogDrafts(a, drafts);
    await expect(loadPendingWorkLogDrafts(b)).resolves.toEqual([]);
    await expect(loadPendingWorkLogDrafts(other)).resolves.toEqual([]);
    await expect(loadPendingWorkLogDrafts(a)).resolves.toEqual(drafts);
  });

  it("persists and reloads pending drafts from storage", async () => {
    const { drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
      { ownerKey },
    );

    await savePendingWorkLogDrafts(ownerKey, drafts);

    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual(drafts);
    const persisted = [...storage.__store.values()].join(" ");
    expect(persisted).not.toContain(payload.notes);
    expect(persisted).not.toContain(payload.participantIds[0]);
  });

  it("uses fresh decryptable envelopes and rejects ciphertext tampering", async () => {
    const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey });
    await savePendingWorkLogDrafts(ownerKey, drafts);
    const [key, first] = [...storage.__store.entries()][0];
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual(drafts);
    await savePendingWorkLogDrafts(ownerKey, drafts);
    const second = storage.__store.get(key)!;
    expect(JSON.parse(second).nonce).not.toBe(JSON.parse(first).nonce);
    expect(JSON.parse(second).ciphertext).not.toBe(JSON.parse(first).ciphertext);
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual(drafts);
    const envelope = JSON.parse(second);
    envelope.ciphertext = (envelope.ciphertext[0] === "0" ? "1" : "0") + envelope.ciphertext.slice(1);
    storage.__store.set(key, JSON.stringify(envelope));
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual([]);
    expect(storage.__store.has(key)).toBe(false);
  });

  it("rejects an envelope transplanted into another owner's storage key", async () => {
    const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey });
    await savePendingWorkLogDrafts(ownerKey, drafts);
    const envelope = [...storage.__store.values()][0];
    const otherOwner = "other@mecorobotics.org";
    await savePendingWorkLogDrafts(otherOwner, drafts.map((draft) => ({ ...draft, ownerKey: otherOwner })));
    const otherKey = [...storage.__store.keys()][1];
    storage.__store.set(otherKey, envelope);
    await expect(loadPendingWorkLogDrafts(otherOwner)).resolves.toEqual([]);
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual(drafts);
  });

  it("isolates drafts by owner and expires them after seven days", async () => {
    const { drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
      { ownerKey },
    );
    await savePendingWorkLogDrafts(
      ownerKey,
      drafts,
      new Date("2026-04-23T18:00:00.000Z"),
    );

    await expect(loadPendingWorkLogDrafts("sam@mecorobotics.org")).resolves.toEqual([]);
    await expect(loadPendingWorkLogDrafts(ownerKey, new Date("2026-04-30T17:59:59.999Z"))).resolves.toEqual(drafts);
    await expect(
      loadPendingWorkLogDrafts(ownerKey, new Date("2026-04-30T18:00:00.000Z")),
    ).resolves.toEqual([]);
  });

  it("purges an encrypted envelope when its SecureStore key is missing", async () => {
    const { drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
      { ownerKey },
    );
    await savePendingWorkLogDrafts(ownerKey, drafts);
    secureStorage.__store.clear();

    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual([]);
    expect([...storage.__store.keys()].some((key) => key.includes(":v2:"))).toBe(false);
  });

  it("marks draft sync attempts and failures visibly", () => {
    const { draft, drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
    );

    const syncingDrafts = markPendingWorkLogDraftSyncing(
      drafts,
      draft.id,
      new Date("2026-04-23T18:05:00.000Z"),
    );
    expect(syncingDrafts[0]).toMatchObject({
      attemptCount: 1,
      status: "syncing",
      updatedAt: "2026-04-23T18:05:00.000Z",
    });

    const failedDrafts = markPendingWorkLogDraftFailed(
      syncingDrafts,
      draft.id,
      "Network unavailable.",
      new Date("2026-04-23T18:06:00.000Z"),
    );
    expect(failedDrafts[0]).toMatchObject({
      error: "Network unavailable.",
      status: "failed",
      updatedAt: "2026-04-23T18:06:00.000Z",
    });
  });

  it.each([Infinity, -Infinity, NaN, 0])("rejects invalid hours %s", (hours) => {
    expect(() => enqueuePendingWorkLogDraft([], { ...payload, hours })).toThrow("positive");
  });

  it("removes a draft after successful sync", () => {
    const { draft, drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
    );

    expect(removePendingWorkLogDraft(drafts, draft.id)).toEqual([]);
  });

  it("keeps independent submissions with the same content", () => {
    const first = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
    );
    const second = enqueuePendingWorkLogDraft(
      first.drafts,
      {
        ...payload,
        participantIds: ["priya", "lucas"],
        notes: "  Route   test work log  ",
      },
      new Date("2026-04-23T18:01:00.000Z"),
    );

    expect(second.didCreate).toBe(true);
    expect(second.draft.id).not.toBe(first.draft.id);
    expect(second.drafts).toHaveLength(2);
  });

  it("allows the same work log payload to be queued for separate owners", () => {
    const first = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
      { ownerKey: "alex@mecorobotics.org" },
    );
    const second = enqueuePendingWorkLogDraft(
      first.drafts,
      payload,
      new Date("2026-04-23T18:01:00.000Z"),
      { ownerKey: "sam@mecorobotics.org" },
    );

    expect(second.didCreate).toBe(true);
    expect(second.drafts).toHaveLength(2);
  });

  it("keeps a draft when the server has independently recorded equal content", () => {
    const { drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
    );
    const serverWorkLog: WorkLog = {
      id: "log-server-1",
      ...payload,
    };

    expect(reconcilePendingWorkLogDrafts(drafts, [serverWorkLog])).toEqual(drafts);
  });

  it("keeps a local draft when matching imports are source evidence or reconstructed", () => {
    const { drafts } = enqueuePendingWorkLogDraft([], payload);
    const records: WorkLog[] = [
      { id: "source-evidence", ...payload, recordType: "source-evidence" },
      { id: "reconstructed", ...payload, recordType: "reconstructed" },
      { id: "unknown-date-and-time", ...payload, recordType: "source-evidence", date: null, hours: null },
    ];

    expect(records.some(isRecordedWorkLog)).toBe(false);
    expect(reconcilePendingWorkLogDrafts(drafts, records)).toEqual(drafts);
  });

  it("scope-matches the server actor before acknowledging an operation", () => {
    const { draft, drafts } = enqueuePendingWorkLogDraft([], payload);
    const other = { id: "server", ...payload, submissionId: draft.id, createdById: "other" };
    const ours = { ...other, createdById: "member" };
    expect(reconcilePendingWorkLogDrafts(drafts, submittedByMember([other], "member"))).toEqual(drafts);
    expect(reconcilePendingWorkLogDrafts(drafts, submittedByMember([ours], undefined))).toEqual(drafts);
    expect(reconcilePendingWorkLogDrafts(drafts, submittedByMember([ours], "member"))).toEqual([]);
  });

  it("keeps attempted matching drafts from another owner", () => {
    const { draft, drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
      { ownerKey: "alex@mecorobotics.org" },
    );
    const attemptedDrafts = markPendingWorkLogDraftFailed(
      markPendingWorkLogDraftSyncing(
        drafts,
        draft.id,
        new Date("2026-04-23T18:01:00.000Z"),
      ),
      draft.id,
      "Network unavailable.",
      new Date("2026-04-23T18:02:00.000Z"),
    );
    const serverWorkLog: WorkLog = {
      id: "log-server-1",
      ...payload,
    };

    expect(
      reconcilePendingWorkLogDrafts(
        attemptedDrafts,
        [serverWorkLog],
        "sam@mecorobotics.org",
      ),
    ).toEqual(attemptedDrafts);
  });

  it("drops matching drafts that already attempted server sync", () => {
    const { draft, drafts } = enqueuePendingWorkLogDraft(
      [],
      payload,
      new Date("2026-04-23T18:00:00.000Z"),
    );
    const attemptedDrafts = markPendingWorkLogDraftFailed(
      markPendingWorkLogDraftSyncing(
        drafts,
        draft.id,
        new Date("2026-04-23T18:01:00.000Z"),
      ),
      draft.id,
      "Network unavailable.",
      new Date("2026-04-23T18:02:00.000Z"),
    );
    const serverWorkLog: WorkLog = {
      id: "log-server-1",
      ...payload,
    };

    expect(reconcilePendingWorkLogDrafts(attemptedDrafts, [{ ...serverWorkLog, submissionId: draft.id }])).toEqual([]);
  });
});
