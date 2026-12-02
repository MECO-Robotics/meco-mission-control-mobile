import type { Member, SessionUser } from "../types/domain";

/** UI permissions use the authenticated identity, never the selected roster filter. */
export function getSessionPermissions(user: SessionUser | null, members: Member[]) {
  const accountId = user?.accountId.trim().toLowerCase();
  const email = user?.email.trim().toLowerCase();
  const signedInMember = (accountId ? members.find((member) => member.id.trim().toLowerCase() === accountId) : null)
    ?? (email ? members.find((member) => member.email?.trim().toLowerCase() === email) : null)
    ?? null;
  const roles = user ? [user.role, signedInMember?.role] : [];
  const canMentorApprove = roles.some((role) => role === "mentor" || role === "admin");
  return {
    signedInMember,
    canMentorApprove,
    canSubmitQa: ["lead", "mentor", "admin"].includes(user?.role ?? signedInMember?.role ?? ""),
    canReassignTasks: canMentorApprove || roles.includes("lead"),
  };
}
