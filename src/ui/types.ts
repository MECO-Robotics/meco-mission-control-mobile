import type { Material, MemberRole } from "../types/domain";
export type ViewTab =
  | "home"
  | "work-tasks" | "work-schedule" | "work-risks" | "work-activity" | "work-documents" | "work-reports"
  | "resources-materials" | "resources-tools" | "resources-parts" | "resources-purchases"
  | "resources-structure"
  | "team-people" | "team-teams";

export type KanbanView = "queue";
export type SchedulePresentation = "agenda" | "calendar" | "timeline";
export type TaskWorkspaceView = { domain: "kanban"; view: KanbanView } | { domain: "schedule"; presentation: SchedulePresentation };
export type ResponsibleGroupFilter = string;

export type StatusGroup = "success" | "info" | "warning" | "danger" | "neutral";

export type WorkLogSortMode = "recent" | "oldest" | "longest" | "shortest";
export type AcquisitionMethod = "stock" | "purchase-cots" | "manufacture";

export type Option = {
  id: string;
  name: string;
};

export type SummaryChipData = {
  label: string;
  value: string;
};

export type MaterialRollup = {
  id: string;
  name: string;
  category: Material["category"];
  onHand: number | null;
  reorderPoint: number | null;
  location: string;
  openPurchaseCount: number;
  openPurchaseQuantity: number | null;
  suggestedOrderQuantity: number | null;
  stock: "low" | "ok" | "unknown";
};

export type EditorMode = "create" | "edit";

export type WorkLogDraft = {
  taskId: string;
  date: string;
  minutes: string;
  participantIdsText: string;
  notes: string;
};

export type MemberDraft = {
  email: string;
  photoUrl: string;
  name: string;
  role: MemberRole;
  elevated: boolean;
  plannedWeeklyAttendanceHours: string;
  plannedAttendanceDays: string[];
  plannedAttendanceNotes: string;
};

export type SubsystemDraft = {
  name: string;
  description: string;
  responsibleEngineerId: string;
  mentorIdsText: string;
};

export type MilestoneSortField = "startDateTime" | "title" | "type";

export type ArchiveFilterMode = "active" | "archived" | "all";
export type BlockerFilterMode =
  | "all"
  | "blocked"
  | "clear"
  | "over-estimate"
  | "overdue"
  | "due-soon"
  | "dependency-wait"
  | "ready-now"
  | "ready-to-qa"
  | "needs-fabrication"
  | "needs-purchase"
  | "unassigned";
export type QaReportDraft = {
  photoUrl?: string;
  projectId: string;
  taskId: string;
  participantIdsText: string;
  result: "pass" | "minor-fix" | "iteration-worthy";
  mentorApproved: boolean;
  notes: string;
  evidenceNotes: string;
  followUpTaskTitle: string;
};

export type EventStyle = {
  label: string;
  rowBackground: string;
  borderColor: string;
  chipBackground: string;
  chipText: string;
};
