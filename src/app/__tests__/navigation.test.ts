import { createElement, useState } from "react";
import { fireEvent, render } from "@testing-library/react-native";
import { WorkspacePanel } from "../../ui/ui";
import { Dimensions, Text } from "react-native";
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

test("all destinations, guidance and notices remain accessible on narrow phones", () => {
  const original = Dimensions.get("window");
  const dimensions = jest.spyOn(Dimensions, "get").mockReturnValue({ ...original, width: 320, height: 640 });
  try {
    const shell = render(createElement(Workspace));
    expect(shell.getAllByRole("tab")).toHaveLength(NAVIGATION.length);
    const swipe = (dx: number, dy = 0) => {
      const pages = shell.getByTestId("workspace-pages");
      fireEvent(pages, "touchStart", { nativeEvent: { pageX: 160, pageY: 200 } });
      const move = { nativeEvent: { pageX: 160 + dx, pageY: 200 + dy, touches: [{}] } };
      if (fireEvent(pages, "moveShouldSetResponder", move)) fireEvent(pages, "responderRelease", move);
    };
    fireEvent.press(shell.getByRole("tab", { name: "Work" }));
    swipe(-80);
    swipe(12);
    swipe(60, 120);
    expect(shell.getByText("Current: work-tasks")).toBeTruthy();
    swipe(80);
    expect(shell.getByText("Current: work-schedule")).toBeTruthy();
    swipe(-80);
    expect(shell.getByText("Current: work-tasks")).toBeTruthy();
    swipe(80);
    swipe(80);
    expect(shell.getByText("Current: work-risks")).toBeTruthy();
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
    dimensions.mockRestore();
  }
});
