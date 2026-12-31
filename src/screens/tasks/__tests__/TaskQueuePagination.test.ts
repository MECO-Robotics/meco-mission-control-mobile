import { createElement } from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { AppThemeProvider } from "../../../ui/themeContext";
import { appThemes } from "../../../theme";
import { ScheduleAgendaScreen } from "../ScheduleAgendaScreen";
import { ScheduleCalendarScreen } from "../ScheduleCalendarScreen";
import { buildScheduleEntries } from "../../../app/appModel";
import { localTodayDate } from "../../../ui/helpers";
import { TaskQueueScreen } from "../TaskQueueScreen";
import type { TaskScreenProps } from "../taskScreenTypes";
import { useTaskQueue } from "../useTaskQueue";
import { makeTask } from "../../../data/__tests__/fixtures/factories";

function queueProps(count: number) {
  const tasks = Array.from({ length: count }, (_, index) => makeTask({
    id: `task-${index}`, title: `Measured task ${index}`, summary: "Prepare robot hardware", subsystemIds: ["drive"], ownerId: "student",
    dueDate: "2026-10-01", status: "not-started", priority: "medium", estimatedHours: 1, actualHours: 0,
  }));
  return {
    activeResponsibleGroupLabel: "Robot Build", activeResponsibleGroupId: "robot-build", responsibleGroups: [{ id: "robot-build", seasonId: "season", name: "Robot Build", icon: "wrench", color: "#B45309", projectIds: ["robot-project"], workTypeIds: [], primaryMemberIds: [], memberIds: [], isArchived: false }],
    appResponsiveStyles: {}, themeColors: {}, members: [{ id: "student", name: "Student" }], membersById: { student: { name: "Student" }, helper: { name: "Avery" } },
    assignmentFor: () => ({}), projectsById: {}, subsystems: [], subsystemsById: {},
    workTypesById: {}, mechanismsById: {}, milestonesById: {}, partInstancesById: {}, eventsById: {},
    tasks,
    taskDependencies: [], taskById: { "task-0": tasks[0] }, qaRequests: [], qaReports: [], risks: [{
      id: "router", title: "Router queue", ownerMemberId: null, ownerGroupId: "robot-build", detail: "Check sample", blocksWork: true, status: "open",
      source: { kind: "report", id: "inspection" }, relatedTargets: [{ kind: "task", id: "task-1" }], mitigationTaskId: "task-0",
    }, {
      id: "help", category: "help", status: "open", ownerMemberId: "helper", detail: "Verify slots",
      source: { kind: "task", id: "task-0" }, relatedTargets: [],
    }], setActiveTab: jest.fn(),
  } as unknown as TaskScreenProps;
}

test("search and owner filters reset pagination and both reset controls restore all owners", () => {
  function Queue({ compact = false }: { compact?: boolean }) {
    const props = queueProps(40);
    const tasks = props.tasks.map(task => ({ ...task, isBlocked: true }));
    tasks.push({ ...tasks[0], id: "other", title: "Another person's task", ownerId: null, assigneeIds: ["helper"] });
    tasks[0].status = "in-progress";
    tasks[0].checklistItems = ["Check belt tension"];
    const log = { id: "log", taskId: "task-0", date: "2026-09-01", participantIds: [], hours: 1, notes: "First slot fits", photoUrl: "https://example.org/photo" };
    const queue = useTaskQueue({ tasks,
      workLogs: [{ ...log, notes: "" }, { ...log, id: "note", photoUrl: undefined }, { ...log, id: "later", notes: "Estimated work", recordType: "reconstructed", date: "2026-09-02" }],
      qaFindings: [{ id: "cut", title: "Slot quality", detail: "", projectId: "robot-project", targetRefs: [],
        createdAt: "", updatedAt: "", reportId: "inspection", severity: "high", status: "open" }],
      activeResponsibleGroupId: props.activeResponsibleGroupId,
      responsibleGroups: props.responsibleGroups, purchaseTaskIds: new Set(),
      canMentorApprove: false, taskLoggedHoursById: {}, membersById: props.membersById, mechanismsById: {}, subsystemsById: {} });
    return createElement(TaskQueueScreen, { ...props, queue, isCompactLayout: compact,
      assignmentFor: task => ({ ...props.assignmentFor(task), canRelease: task.id === "task-0" }),
    });
  }
  const view = render(createElement(Queue, { compact: true }));
  expect(view.getAllByText("Blocked by unresolved work").length).toBeGreaterThan(0);
  expect(view.getByText("Router queue · Robot Build")).toBeTruthy();
  expect(view.getByText("Follow-up · Measured task 0 · Student")).toBeTruthy();
  expect(view.getAllByText("Log work").length).toBeGreaterThan(0);
  expect(view.queryByText("Prepare robot hardware")).toBeNull();
  expect(view.queryByText("Release")).toBeNull();
  expect(view.getByText(/View work photo · /)).toBeTruthy();
  expect(view.getByText(/First slot fits/)).toBeTruthy();
  expect(view.getByText("Help requested · Avery · Verify slots")).toBeTruthy();
  fireEvent.press(view.getByText("Need help"));
  fireEvent.press(view.getByText("Use latest work note"));
  expect(view.getByLabelText("Reason").props.value).toBe("First slot fits");
  expect(view.queryByText("Use latest work note")).toBeNull();
  fireEvent.press(view.getByText("Cancel"));
  fireEvent.press(view.getByRole("button", { name: "Details and actions for Measured task 0", expanded: false }));
  expect(view.getByText("Prepare robot hardware")).toBeTruthy();
  expect(view.getByText(/First slot fits/)).toBeTruthy();
  expect(view.getByText(/View work photo · /)).toBeTruthy();
  expect(view.getByText(/This task addresses · Router queue/)).toBeTruthy();
  expect(view.getByText(/Linked QA · open · Slot quality/)).toBeTruthy();
  expect(view.getByText("- Check belt tension")).toBeTruthy();
  expect(view.getByText("Release")).toBeTruthy();
  fireEvent.press(view.getByRole("button", { name: "Hide details for Measured task 0", expanded: true }));
  expect(view.queryByText("- Check belt tension")).toBeNull();
  view.rerender(createElement(Queue, { compact: false }));
  expect(view.getByText("- Check belt tension")).toBeTruthy();
  expect(view.queryByText("More")).toBeNull();
  expect(view.getByText("Owner needed")).toBeTruthy();
  fireEvent.press(view.getByText("Filters"));
  fireEvent.changeText(view.getByPlaceholderText("Search tasks"), "slot fits");
  fireEvent.press(view.getByText("Done"));
  expect(view.getByText("Measured task 0")).toBeTruthy();
  expect(view.queryByText("Measured task 1")).toBeNull();
  fireEvent.press(view.getByText("Filters"));
  fireEvent.changeText(view.getByPlaceholderText("Search tasks"), "Avery");
  fireEvent.press(view.getByText("Done"));
  expect(view.getByText("Another person's task")).toBeTruthy();
  expect(view.queryByText("Measured task 0")).toBeNull();
  fireEvent.press(view.getByText("Filters"));
  fireEvent.press(view.getByText("Reset filters"));
  fireEvent.press(view.getByText("Done"));
  fireEvent.press(view.getByRole("button", { name: "Next page" }));
  expect(view.queryByText("Measured task 0")).toBeNull();
  fireEvent.press(view.getByText("Filters"));
  fireEvent.press(view.getByText("Student"));
  fireEvent.press(view.getByText("Done"));
  expect(view.queryByText("Another person's task")).toBeNull();
  expect(view.getByText("Measured task 0")).toBeTruthy();
  fireEvent.press(view.getByText("Filters"));
  fireEvent.changeText(view.getByPlaceholderText("Search tasks"), "no match");
  fireEvent.press(view.getByText("Done"));
  expect(view.getByText("No matching tasks")).toBeTruthy();
  fireEvent.press(view.getByText("Reset filters"));
  expect(view.getByText("Measured task 0")).toBeTruthy();
  expect(view.getByText("Another person's task")).toBeTruthy();
  fireEvent.press(view.getByRole("button", { name: "Next page" }));
  fireEvent.press(view.getByText("Filters"));
  fireEvent.changeText(view.getByPlaceholderText("Search tasks"), "Measured task 1");
  fireEvent.press(view.getByText("Reset filters"));
  fireEvent.press(view.getByText("Done"));
  expect(view.getByText("Measured task 0")).toBeTruthy();
  expect(view.getByText("Another person's task")).toBeTruthy();

  view.unmount();
  const events = buildScheduleEntries([{
    id: "shop", seasonId: "season", projectIds: [], title: "Shop", meetingType: "build", location: "Room 12",
    description: "Bring intake jig", date: localTodayDate(), startAt: null, endAt: null,
  }], [], []);
  const calendar = render(createElement(AppThemeProvider, { value: { mode: "dark", colors: appThemes.dark } },
    createElement(ScheduleCalendarScreen, {
      ...queueProps(0), events, projects: [], tasks: [makeTask({ id: "old", title: "Previous season", dueDate: "2001-02-03" })],
    })));
  expect(calendar.getByText("Sun")).toHaveStyle({ color: appThemes.dark.ink });
  expect(calendar.getByText(/Room 12/)).toBeTruthy();
  expect(calendar.getByText("Bring intake jig")).toHaveStyle({ color: appThemes.dark.ink });
  fireEvent.press(calendar.getByText("Next"));
  expect(calendar.queryByText("Bring intake jig")).toBeNull();
  calendar.unmount();
  const agenda = render(createElement(ScheduleAgendaScreen, {
    ...queueProps(0), events, projects: [], tasks: [makeTask({ id: "elsewhere", title: "Unrelated", dueDate: localTodayDate() })],
    milestoneSearch: "room 12", milestoneSortField: "startDateTime", milestoneSortOrder: "asc", milestoneTypeFilter: "all", isCompactLayout: true,
  }));
  expect(agenda.getByText("Bring intake jig")).toBeTruthy();
  expect(agenda.queryByText("Unrelated")).toBeNull();
});
