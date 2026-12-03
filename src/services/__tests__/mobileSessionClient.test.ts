import { MobileSessionClient } from "../mobileSessionClient";
import type { PersistedAuthSession } from "../authSessionStorage";

const fetchMock = jest.fn();
global.fetch = fetchMock;

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response);
}

function buildSession(overrides: Partial<PersistedAuthSession> = {}) {
  return {
    accessTokenExpiresAt: "2026-08-10T14:00:00.000Z",
    deviceNumber: "123456789012345",
    refreshToken: "refresh-one",
    session: {
      createdAt: "2026-08-10T12:00:00.000Z",
      id: "session-one",
      lastUsedAt: "2026-08-10T12:00:00.000Z",
    },
    sessionExpiresAt: "2026-11-08T12:00:00.000Z",
    token: "access-one",
    user: {
      accountId: "member-one",
      authProvider: "email" as const,
      email: "member@mecorobotics.org",
      hostedDomain: "mecorobotics.org",
      name: "Member One",
      picture: null,
    },
    ...overrides,
  };
}

describe("MobileSessionClient", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-10T12:00:00.000Z"));
    fetchMock.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("refreshes once and retries an authenticated request once after 401", async () => {
    let session: PersistedAuthSession | null = buildSession();
    const rotated = buildSession({ token: "access-two", refreshToken: "refresh-two" });
    fetchMock
      .mockReturnValueOnce(jsonResponse({ message: "expired" }, 401))
      .mockReturnValueOnce(jsonResponse(rotated))
      .mockReturnValueOnce(jsonResponse({ ok: true }));
    const client = new MobileSessionClient({
      baseUrl: "https://api.example.test",
      getSession: () => session,
      getSessionVersion: () => 0,
      onSessionExpired: jest.fn(),
      saveSession: async (next) => {
        session = next;
        return true;
      },
    });

    await expect(client.request("/api/bootstrap")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((fetchMock.mock.calls[2][1].headers as Headers).get("Authorization")).toBe(
      "Bearer access-two",
    );
  });
});

test("does not replay an old account's mutation with a newly signed-in account token", async () => {
  let session = buildSession({ accessTokenExpiresAt: "2099-01-01T00:00:00Z" });
  let version = 0;
  let respond!: (value: Response) => void;
  fetchMock.mockReset().mockReturnValueOnce(new Promise<Response>((resolve) => { respond = resolve; }));
  const client = new MobileSessionClient({
    baseUrl: "https://api.example.test", getSession: () => session, getSessionVersion: () => version,
    onSessionExpired: jest.fn(), saveSession: jest.fn(async () => true),
  });
  const pending = client.request("/api/tasks", { method: "POST", body: "{}" });
  session = buildSession({ token: "other-account-token" });
  version += 1;
  respond(await jsonResponse({ message: "expired" }, 401));
  await expect(pending).rejects.toMatchObject({ name: "SessionChangedError" });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
