import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import {
  enqueuePendingWorkLogDraft,
} from "../workLogDraftSync";
import {
  loadPendingWorkLogDrafts,
  savePendingWorkLogDrafts,
} from "../workLogDraftStorage";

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

  it("uses fresh decryptable envelopes and rejects ciphertext tampering", async () => {
    const localPhoto = { id: "1".repeat(36), projectId: "robot" };
    const { drafts } = enqueuePendingWorkLogDraft([], payload, new Date(), { ownerKey, localPhoto });
    await savePendingWorkLogDrafts(ownerKey, drafts);
    const [key, first] = [...storage.__store.entries()][0];
    const persisted = [...storage.__store.values()].join(" ");
    expect(persisted).not.toContain(payload.notes);
    expect(persisted).not.toContain(localPhoto.id);
    await expect(loadPendingWorkLogDrafts("another@example.test")).resolves.toEqual([]);
    expect(persisted).not.toContain(payload.participantIds[0]);
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual(drafts);
    await savePendingWorkLogDrafts(ownerKey, drafts);
    const second = storage.__store.get(key)!;
    expect(JSON.parse(second).nonce).not.toBe(JSON.parse(first).nonce);
    expect(JSON.parse(second).ciphertext).not.toBe(JSON.parse(first).ciphertext);
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual(drafts);
    await savePendingWorkLogDrafts(ownerKey, [{ ...drafts[0], status: "syncing" }]);
    expect((await loadPendingWorkLogDrafts(ownerKey))[0]).toMatchObject({ status: "failed", rejected: true, localPhoto });
    const envelope = JSON.parse(second);
    envelope.ciphertext = (envelope.ciphertext[0] === "0" ? "1" : "0") + envelope.ciphertext.slice(1);
    storage.__store.set(key, JSON.stringify(envelope));
    await expect(loadPendingWorkLogDrafts(ownerKey)).resolves.toEqual([]);
    expect(storage.__store.has(key)).toBe(false);
  });
});
