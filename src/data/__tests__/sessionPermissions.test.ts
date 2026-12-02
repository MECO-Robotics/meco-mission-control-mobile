import { getSessionPermissions } from "../sessionPermissions";
import type { Member, SessionUser } from "../../types/domain";
import { makeMember } from "./fixtures/factories";

const user: SessionUser = {
  accountId: "student", name: "Student", email: "student@example.com",
  authProvider: "email", picture: null, hostedDomain: "example.com",
};
const mentor: Member = makeMember({ id: "mentor", name: "Mentor", role: "mentor" });

test.each([
  ["student", false, false], ["external", false, false], ["lead", false, true],
  ["mentor", true, true], ["admin", true, true], [undefined, false, false],
] as const)("authenticated %s role grants the intended actions", (role, approve, reassign) => {
  expect(getSessionPermissions({ ...user, role }, [mentor])).toMatchObject({
    signedInMember: null, canMentorApprove: approve, canReassignTasks: reassign,
  });
});

test("absent session cannot inherit a roster member's missing email", () => {
  expect(getSessionPermissions(null, [mentor])).toEqual({
    signedInMember: null, canMentorApprove: false, canReassignTasks: false, canSubmitQa: false,
  });
});

test.each(["lead", "mentor", "admin"] as const)("matched %s member remains a session fallback", (role) => {
  const member: Member = makeMember({ id: user.accountId, name: user.name, role });
  expect(getSessionPermissions({ ...user, role: "student" }, [member])).toEqual({
    signedInMember: member, canMentorApprove: role !== "lead", canReassignTasks: true, canSubmitQa: false,
  });
});

test.each([
  { accountId: " MENTOR " }, { email: " MENTOR@EXAMPLE.COM " },
])("matches a normalized account ID or email: %j", (identity) => {
  const member = { ...mentor, email: "mentor@example.com" };
  expect(getSessionPermissions({ ...user, ...identity }, [member]).signedInMember).toBe(member);
});

test("same-name roster entries cannot impersonate the account or shadow its stable ID", () => {
  const unrelated = { ...mentor, name: user.name, email: "" };
  const actual = makeMember({ id: user.accountId, name: user.name, role: "student" });
  expect(getSessionPermissions({ ...user, email: " " }, [unrelated])).toMatchObject({ signedInMember: null, canMentorApprove: false });
  expect(getSessionPermissions(user, [unrelated, { ...unrelated, email: user.email }, actual])).toMatchObject({
    signedInMember: actual, canMentorApprove: false,
  });
  const byEmail = { ...actual, id: "different-roster-id", email: user.email };
  expect(getSessionPermissions(user, [unrelated, byEmail]).signedInMember).toBe(byEmail);
});

test("selected person and roster filter do not grant privileges", () => {
  const student: Member = makeMember({ id: user.accountId, name: user.name, role: "student" });
  for (const selectedMemberId of [student.id, mentor.id]) {
    const session = { ...user, selectedMemberId, activePersonFilter: selectedMemberId };
    expect(getSessionPermissions(session, [mentor, student])).toMatchObject({
      signedInMember: student, canMentorApprove: false, canReassignTasks: false,
    });
  }
});

test.each(["student", "lead", "mentor", "admin"] as const)("%s QA workflow permission matches task mutation authority", (role) => {
  const session = { accountId: "actor", name: "Actor", email: "actor@example.com", authProvider: "email" as const, hostedDomain: "example.com", picture: null, role };
  expect(getSessionPermissions(session, []).canSubmitQa).toBe(role !== "student");
});
