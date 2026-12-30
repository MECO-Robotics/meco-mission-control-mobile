import { createElement, useState } from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { isLiquidGlassAvailable } from "expo-glass-effect";
import { usesExpressiveStyle } from "../../ui/responsive";
import { WorkspacePanel } from "../../ui/ui";
import { AccessibilityInfo, Dimensions, Text } from "react-native";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { appThemes } from "../../theme";
import type { ViewTab } from "../../ui/types";
import { NAVIGATION } from "../navigation";

jest.mock("expo-glass-effect", () => ({
  GlassView: jest.requireActual("react-native").View,
  isGlassEffectAPIAvailable: () => true,
  isLiquidGlassAvailable: jest.fn(() => true),
}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("../components/DeviceSessionsModal", () => ({ DeviceSessionsModal: () => null }));

function Workspace() {
  const [dark, setDark] = useState(false);
  const themeMode = dark ? "dark" : "light";
  const [activeTab, setActiveTab] = useState<ViewTab>("home");
  const [isPersonMenuVisible, setPersonMenu] = useState(false);
  return createElement(WorkspaceShell, {
    activeTab, onSelectTab: setActiveTab, activeTabContent: createElement(Text, null, `Current: ${activeTab}`),
    editorModals: null, deviceSessions: [], deviceSessionsError: null, isDeviceSessionsVisible: false,
    isLoadingDeviceSessions: false, isPersonMenuVisible, onCloseDeviceSessions: jest.fn(),
    onClosePersonMenu: () => setPersonMenu(false), onOpenDeviceSessions: jest.fn(),
    onOpenPersonMenu: () => setPersonMenu(true), onRefresh: jest.fn(), onRevokeAllDeviceSessions: jest.fn(),
    onRevokeDeviceSession: jest.fn(), onSignOut: jest.fn(), onToggleTheme: () => setDark(!dark),
    personInitial: "A", syncError: null, syncStatusLabel: "Connected", themeColors: appThemes[themeMode], themeMode,
  });
}

test("all destinations, guidance and notices remain accessible on narrow phones", async () => {
  const transparency = jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  const original = Dimensions.get("window");
  const dimensions = jest.spyOn(Dimensions, "get").mockReturnValue({ ...original, width: 320, height: 640 });
  try {
    expect(usesExpressiveStyle("android", 35)).toBe(false);
    expect(usesExpressiveStyle("android", 36)).toBe(true);
    expect(usesExpressiveStyle("ios", "27.0")).toBe(false);
    jest.mocked(isLiquidGlassAvailable).mockReturnValueOnce(false);
    const older = render(createElement(Workspace));
    expect(older.getByTestId("workspace-navigation")).toHaveStyle({ position: "relative" });
    expect(older.queryByTestId("workspace-glass")).toBeNull();
    expect(transparency).not.toHaveBeenCalled();
    older.unmount();
    const glass = render(createElement(Workspace));
    expect(await glass.findByTestId("workspace-glass")).toBeTruthy();
    expect(glass.getByTestId("workspace-navigation")).toHaveStyle({ position: "absolute" });
    glass.unmount();
    transparency.mockResolvedValue(true);
    const shell = render(createElement(Workspace));
    await act(async () => {});
    expect(shell.getByTestId("workspace-navigation")).toHaveStyle({ position: "relative" });
    expect(shell.queryByTestId("workspace-glass")).toBeNull();
    expect(shell.getAllByRole("tab")).toHaveLength(NAVIGATION.length);
    for (const section of NAVIGATION) {
      fireEvent.press(shell.getByRole("tab", { name: section.label }));
      for (const child of section.views) {
        if (section.views.length > 1) fireEvent.press(shell.getByRole("tab", { name: child.label }));
        expect(shell.getByRole("tab", { name: child.label, selected: true })).toBeTruthy();
        expect(shell.getByText(`Current: ${child.value}`)).toBeTruthy();
      }
    }
    fireEvent.press(shell.getByRole("button", { name: "Open account menu" }));
    expect(shell.getByRole("button", { name: "Sign out" })).toHaveStyle({ backgroundColor: appThemes.light.canvas });
    fireEvent.press(shell.getByText("Theme: Light"));
    expect(shell.getByRole("button", { name: "Sign out" })).toHaveStyle({ backgroundColor: appThemes.dark.canvas });
    expect(shell.getByText("Sign out")).toHaveStyle({ color: appThemes.dark.ink });
    shell.unmount();

    const props = { title: "Activity", subtitle: "How to log", children: createElement(Text, null, "Entry") };
    const panel = render(createElement(WorkspacePanel, props));
    expect(panel.queryByText(props.subtitle)).toBeNull();
    fireEvent.press(panel.getByRole("button", { name: props.title, expanded: false }));
    expect(panel.getByText(props.subtitle)).toBeTruthy();
    fireEvent.press(panel.getByRole("button", { name: props.title, expanded: true }));
    panel.rerender(createElement(WorkspacePanel, { ...props, keepSubtitleVisible: true, subtitle: "Failed drafts" }));
    expect(panel.getByText("Failed drafts")).toBeTruthy();
    expect(panel.getByText("Entry")).toBeTruthy();
  } finally {
    transparency.mockRestore();
    dimensions.mockRestore();
  }
});
