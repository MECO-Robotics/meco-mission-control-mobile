import { createElement } from "react";
import { fireEvent, render } from "@testing-library/react-native";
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
    appResponsiveStyles: {}, themeColors: {}, members: [{ id: "student", name: "Student" }], membersById: {},
    assignmentFor: () => ({}), projectsById: {}, subsystems: [], subsystemsById: {},
    workTypesById: {}, mechanismsById: {}, milestonesById: {}, partInstancesById: {}, eventsById: {},
    tasks,
    taskDependencies: [], taskById: {}, qaRequests: [], qaReports: [], risks: [], setActiveTab: jest.fn(),
  } as unknown as TaskScreenProps;
}

test("search and owner filters reset pagination and both reset controls restore all owners", () => {
  function Queue() {
    const props = queueProps(40);
    const tasks = props.tasks;
    tasks.push({ ...tasks[0], id: "other", title: "Another person's task", ownerId: "other" });
    const queue = useTaskQueue({ tasks, activeResponsibleGroupId: props.activeResponsibleGroupId,
      responsibleGroups: props.responsibleGroups, purchaseTaskIds: new Set(),
      canMentorApprove: false, taskLoggedHoursById: {}, membersById: {}, mechanismsById: {}, subsystemsById: {} });
    return createElement(TaskQueueScreen, { ...props, queue });
  }
  const view = render(createElement(Queue));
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
});
