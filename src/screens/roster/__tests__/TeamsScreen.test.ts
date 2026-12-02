import { createElement } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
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

test("team edits and archive/restore rely on the reconciled mutation", async () => {
  const screenProps = props();
  const view = renderTeams(screenProps);

  fireEvent.press(view.getByText("Edit team"));
  fireEvent.press(view.getByText("Update team"));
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
