import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { GestureResponderEvent } from "react-native";
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Text } from "../../i18n";
import type { AppThemeColors, AppThemeName } from "../../theme";
import type { MobileDeviceSessionSummary } from "../../types/domain";
import type { AppScreenProps } from "../../screens/types";
import type { ViewTab } from "../../ui/types";
import { getResponsiveMetrics } from "../../ui/responsive";
import { styles } from "../../ui/styles";
import { SectionTabs } from "../../ui/ui";
import { getNavigationSection } from "../navigation";
import { DeviceSessionsModal } from "./DeviceSessionsModal";
import { WorkspaceNavigation } from "./WorkspaceNavigation";
import { PersonMenu } from "./PersonMenu";

type WorkspaceShellProps = {
  activeTab: ViewTab;
  activeTabContent: ReactNode;
  editorModals: ReactNode;
  deviceSessions: MobileDeviceSessionSummary[];
  deviceSessionsError: string | null;
  isDeviceSessionsVisible: boolean;
  isLoadingDeviceSessions: boolean;
  isPersonMenuVisible: boolean;
  onCloseDeviceSessions: () => void;
  onClosePersonMenu: () => void;
  onOpenDeviceSessions: () => void;
  onOpenPersonMenu: () => void;
  onRefresh: AppScreenProps["syncFromBackend"];
  onRevokeAllDeviceSessions: () => void;
  onRevokeDeviceSession: (id: string) => void;
  onSelectTab: (view: ViewTab) => void;
  onSignOut: () => void;
  onToggleTheme: () => void;
  personInitial: string;
  syncError: string | null;
  syncStatusLabel: string;
  themeColors: AppThemeColors;
  themeMode: AppThemeName;
};

export function WorkspaceShell(props: WorkspaceShellProps) {
  const { activeTab, onSelectTab, themeColors: colors } = props;
  const section = getNavigationSection(activeTab);
  const { width, height } = useWindowDimensions();
  const isCompact = getResponsiveMetrics(Math.min(width, height)).isCompact;
  const tabs = section.views.length > 1
    ? <SectionTabs inline={isCompact} activeValue={activeTab} onChange={onSelectTab} options={section.views} />
    : null;
  const touchStart = useRef({ x: 0, y: 0 });
  const swipeTarget = ({ nativeEvent: { pageX, pageY } }: GestureResponderEvent) => {
    const dx = pageX - touchStart.current.x;
    const dy = pageY - touchStart.current.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    const index = section.views.findIndex(view => view.value === activeTab);
    return section.views[index + Math.sign(dx)]?.value;
  };
  const previousViews = useRef<Record<string, ViewTab>>({});
  const [navigationHeight, setNavigationHeight] = useState(0);
  const scroll = useRef<ScrollView>(null);
  const scrollPositions = useRef<Partial<Record<ViewTab, number>>>({});
  useEffect(() => {
    previousViews.current[section.value] = activeTab;
    scroll.current?.scrollTo({ y: scrollPositions.current[activeTab] ?? 0, animated: false });
  }, [activeTab, section.value]);
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (activeTab === "home") return false;
      onSelectTab("home");
      return true;
    });
    return () => subscription.remove();
  }, [activeTab, onSelectTab]);

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
      <StatusBar style={props.themeMode === "dark" ? "light" : "dark"} />
      <View style={[local.header, { borderBottomColor: colors.border }, isCompact && local.phoneHeader]}>
        {isCompact && tabs ? tabs : <View style={[local.title, isCompact && { paddingLeft: 12 }]}>
          {!isCompact && <Text style={[local.eyebrow, { color: colors.subtleText }]}>MECO Mission Control</Text>}
          <Text accessibilityRole="header" style={[local.heading, { color: colors.ink }]}>{isCompact ? "Mission Control" : section.label}</Text>
        </View>}
        <Pressable accessibilityRole="button" accessibilityLabel="Open account menu" onPress={props.onOpenPersonMenu}
          style={[local.account, { backgroundColor: colors.navySurface }]}>
          <Text style={{ color: colors.navyInk, fontWeight: "700", fontSize: 18 }}>{props.personInitial}</Text>
        </Pressable>
      </View>
      {!isCompact && tabs}
      <View testID="workspace-pages" style={{ flex: 1 }}
        onTouchStart={({ nativeEvent: { pageX, pageY } }) => { touchStart.current = { x: pageX, y: pageY }; }}
        onMoveShouldSetResponder={event => event.nativeEvent.touches.length === 1 && !!swipeTarget(event)}
        onResponderRelease={event => {
          const target = swipeTarget(event);
          if (target) onSelectTab(target);
        }}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={[styles.screen, { backgroundColor: colors.canvas }]}
          contentContainerStyle={styles.screenContent} scrollEventThrottle={100}
          onScroll={(event) => { scrollPositions.current[activeTab] = event.nativeEvent.contentOffset.y; }}>
          {props.syncError ? <View style={[styles.calloutBox, { backgroundColor: colors.surface }]}>
            <Text style={{ color: colors.ink }}>{props.syncError}</Text>
            <Pressable accessibilityRole="button" onPress={() => props.onRefresh("retry-drafts")} style={local.action}>
              <Text style={{ color: colors.blue }}>Retry sync</Text>
            </Pressable>
          </View> : null}
          {props.activeTabContent}
        </ScrollView>
      </View>
      <View accessibilityRole="tablist" style={[local.bottom, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        {NAVIGATION.map((item) => {
          const selected = item.value === section.value;
          return <Pressable key={item.value} accessibilityRole="tab" accessibilityLabel={item.label}
            accessibilityState={{ selected }} onPress={() => onSelectTab(previousViews.current[item.value] ?? item.views[0].value)}
            style={[local.tab, isCompact && { minHeight: 48 }, selected && { borderTopColor: colors.blue }]}>
            <Text style={{ color: selected ? colors.navyInk : colors.subtleText, fontWeight: selected ? "700" : "400" }}>{item.label}</Text>
          </Pressable>;
        })}
      </View>
      {props.editorModals}
      <PersonMenu visible={props.isPersonMenuVisible} onClose={props.onClosePersonMenu}
        onOpenDeviceSessions={props.onOpenDeviceSessions} onRefresh={props.onRefresh}
        onSignOut={props.onSignOut} onToggleTheme={props.onToggleTheme}
        themeMode={props.themeMode} themeColors={colors} syncStatusLabel={props.syncStatusLabel} />
      <DeviceSessionsModal error={props.deviceSessionsError} isLoading={props.isLoadingDeviceSessions}
        onClose={props.onCloseDeviceSessions} onRevoke={props.onRevokeDeviceSession}
        onRevokeAll={props.onRevokeAllDeviceSessions} sessions={props.deviceSessions}
        themeColors={colors} visible={props.isDeviceSessionsVisible} />
    </SafeAreaView>
  );
}

const local = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1 },
  phoneHeader: { paddingLeft: 0, paddingRight: 8, paddingVertical: 3 },
  title: { flex: 1 }, eyebrow: { fontSize: 12 }, heading: { fontSize: 22, fontWeight: "700", marginTop: 4 },
  account: { minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  action: { minHeight: 44, justifyContent: "center" },
});
