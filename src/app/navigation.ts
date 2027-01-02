import type { ViewTab } from "../ui/types";

export const NAVIGATION = [
  { value: "home", label: "Home", views: [{ value: "home", label: "Home" }] },
  { value: "work", label: "Work", views: [
    { value: "work-tasks", label: "Kanban" },
    { value: "work-schedule", label: "Schedule" },
    { value: "work-risks", label: "Risks" },
    { value: "work-documents", label: "Documents" },
    { value: "work-reports", label: "QA / Reports" },
    { value: "work-activity", label: "Activity" },
  ] },
  { value: "team", label: "Team", views: [
    { value: "team-people", label: "People" },
    { value: "team-teams", label: "Teams" },
  ] },
  { value: "resources", label: "Resources", views: [
    { value: "resources-materials", label: "Materials" },
    { value: "resources-tools", label: "Tools" },
    { value: "resources-parts", label: "Parts" },
    { value: "resources-purchases", label: "Purchases" },
    { value: "resources-structure", label: "Structure" },
  ] },
] satisfies { value: "home" | "work" | "team" | "resources"; label: string; views: { value: ViewTab; label: string }[] }[];

export function getNavigationSection(view: ViewTab) {
  return NAVIGATION.find((section) => section.views.some((item) => item.value === view))!;
}
