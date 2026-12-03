import { act, renderHook } from "@testing-library/react-native";
import { mecoSnapshot } from "../../data/__tests__/fixtures/mockData";
import { useMemberEditor } from "../editorModals/useMemberEditor";
import { useSubsystemEditor } from "../editorModals/useSubsystemEditor";

const mutation = () => jest.fn(async (_path: string, _init: RequestInit) => true);
const body = (mutate: ReturnType<typeof mutation>, index = 0) => JSON.parse(mutate.mock.calls[index][1].body as string);

test("member edits retain normalized profile and attendance fields", async () => {
  const mutate = mutation();
  const { result } = renderHook(() => useMemberEditor({ members: mecoSnapshot.members, canMentorApprove: true, mutate }));
  act(() => result.current.edit("ava"));
  act(() => result.current.updateDraft({ email: " PERSON@EXAMPLE.COM ", plannedWeeklyAttendanceHours: "-2", photoUrl: " https://example.com/p.jpg " }));
  await act(async () => { await result.current.save(); });
  expect(mutate.mock.calls[0][0]).toBe("/api/members/ava");
  expect(body(mutate)).toMatchObject({ email: "person@example.com", plannedWeeklyAttendanceHours: 0, photoUrl: "https://example.com/p.jpg" });
});

test("member writes omit removed class-year data for every role", async () => {
  const mutate = mutation();
  const { result } = renderHook(() => useMemberEditor({ members: mecoSnapshot.members, canMentorApprove: true, mutate }));
  act(() => result.current.edit("ava"));
  act(() => result.current.updateDraft({ role: "lead" }));
  await act(async () => { await result.current.save(); });
  expect(body(mutate)).not.toHaveProperty("classYear");
  act(() => result.current.edit("jordan"));
  await act(async () => { await result.current.save(); });
  expect(body(mutate, 1)).not.toHaveProperty("classYear");
});

test("subsystem editing has no duplicate free-text risk field", async () => {
  const mutate = mutation();
  const { result } = renderHook(() => useSubsystemEditor({ members: mecoSnapshot.members, mutate }));
  act(() => result.current.open());
  act(() => result.current.updateDraft({ name: "Frame", description: "Frame build", responsibleEngineerId: "ava", mentorIdsText: "lucas,missing" }));
  await act(async () => { await result.current.save(); });
  expect(body(mutate)).toEqual({ name: "Frame", description: "Frame build", parentSubsystemId: null, responsibleEngineerId: "ava", mentorIds: ["lucas"] });
  expect(body(mutate)).not.toHaveProperty("risks");
});

test("editing subsystem description preserves its existing hierarchy", async () => {
  const mutate = mutation();
  const { result } = renderHook(() => useSubsystemEditor({ members: mecoSnapshot.members, mutate }));
  act(() => result.current.open({ ...mecoSnapshot.subsystems[0], parentSubsystemId: "parent", responsibleEngineerId: "ava" }));
  act(() => result.current.updateDraft({ description: "Updated description" }));
  await act(async () => { await result.current.save(); });
  expect(body(mutate)).not.toHaveProperty("parentSubsystemId");
});
