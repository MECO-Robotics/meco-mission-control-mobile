import { createElement } from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { appThemes } from "../../../theme";
import { AppThemeProvider } from "../../../ui/themeContext";
import type { AppScreenProps } from "../../types";
import { TeamsScreen } from "../TeamsScreen";

const group = { id: "group", seasonId: "season", name: "Build", icon: "wrench" as const, color: "#B45309", projectIds: ["project"], workTypeIds: [], primaryMemberIds: [], memberIds: ["member"], isArchived: false };
function props(isArchived = false) {
  return {
    responsibleGroups: [{ ...group, isArchived }], members: [{ id: "member", name: "Student", role: "student", email: "", elevated: false, seasonId: "season", activeSeasonIds: ["season"] }],
    projects: [{ id: "project", teamId: "team", seasonId: "season", name: "Robot", projectType: "robot", description: "", status: "active" }],
    tasks: [], themeColors: appThemes.light, canMentorApprove: true, mutate: jest.fn(async () => true), syncFromBackend: jest.fn(async () => undefined),
    openTaskQueueFromTask: jest.fn(), setSelectedMemberId: jest.fn(), setActiveTab: jest.fn(),
  } as unknown as AppScreenProps;
}
function renderTeams(screenProps: AppScreenProps) {
  return render(createElement(AppThemeProvider, { value: { colors: appThemes.light, mode: "light" } }, createElement(TeamsScreen, screenProps)));
}

test("new teams include the platform-required icon and color", async () => {
  const screenProps = props();
  const view = renderTeams(screenProps);
  fireEvent.press(view.getByText("Add team"));
  fireEvent.changeText(view.getByPlaceholderText("Team name"), "Programming");
  await act(async () => fireEvent.press(view.getByRole("button", { name: "Add team" })));
  await waitFor(() => expect(screenProps.mutate).toHaveBeenCalledTimes(1));
  const [path, init] = jest.mocked(screenProps.mutate).mock.calls[0];
  expect(path).toBe("/api/responsible-groups");
  expect(init.method).toBe("POST");
  expect(JSON.parse(String(init.body))).toMatchObject({ name: "Programming", seasonId: "season", icon: "users", color: "#4F86C6" });
});

test("team edits and archive/restore rely on the reconciled mutation", async () => {
  const screenProps = props();
  const view = renderTeams(screenProps);

  fireEvent.press(view.getByText("Edit team"));
  await act(async () => fireEvent.press(view.getByText("Update team")));
  await waitFor(() => expect(screenProps.mutate).toHaveBeenCalledTimes(1));

  fireEvent.press(view.getByText("Archive"));
  await waitFor(() => expect(screenProps.mutate).toHaveBeenCalledTimes(2));

  const archivedProps = props(true);
  view.rerender(createElement(AppThemeProvider, { value: { colors: appThemes.light, mode: "light" } }, createElement(TeamsScreen, archivedProps)));
  fireEvent.press(view.getByRole("button", { name: "Show teams: Active" }));
  fireEvent.press(view.getByText("Archived"));
  fireEvent.press(view.getByText("Restore"));
  await waitFor(() => expect(archivedProps.mutate).toHaveBeenCalledTimes(1));
  expect(screenProps.syncFromBackend).not.toHaveBeenCalled();
  expect(archivedProps.syncFromBackend).not.toHaveBeenCalled();
});
