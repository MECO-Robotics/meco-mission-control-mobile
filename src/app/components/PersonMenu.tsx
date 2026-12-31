import { SymbolView } from "expo-symbols";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { Text } from "../../i18n";
import { spacing, type AppThemeColors, type AppThemeName } from "../../theme";
import { settingsRowStyle, styles, symbolFrame } from "../../ui/styles";

type Props = {
  visible: boolean;
  onClose: () => void;
  onOpenDeviceSessions: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
  onToggleTheme: () => void;
  themeMode: AppThemeName;
  themeColors: AppThemeColors;
  syncStatusLabel: string;
};

export function PersonMenu(props: Props) {
  const { themeColors: colors } = props;
  const actions = [
    { icon: { ios: "circle.lefthalf.filled", android: "contrast" }, label: `Theme: ${props.themeMode === "dark" ? "Dark" : "Light"}`, onPress: props.onToggleTheme },
    { icon: { ios: "desktopcomputer", android: "devices" }, label: "Signed-in devices", onPress: () => { props.onClose(); props.onOpenDeviceSessions(); } },
    { icon: { ios: "arrow.clockwise", android: "refresh" }, label: "Refresh data", onPress: () => { props.onClose(); props.onRefresh(); } },
    { icon: { ios: "rectangle.portrait.and.arrow.right", android: "logout" }, label: "Sign out", destructive: true, onPress: props.onSignOut },
    { icon: { ios: "xmark", android: "close" }, label: "Close", onPress: props.onClose },
  ] as const;
  return <Modal animationType="slide" onRequestClose={props.onClose} visible={props.visible}
    supportedOrientations={["portrait", "landscape-left", "landscape-right"]} transparent>
    <Pressable onPress={props.onClose} style={styles.overlayScrim}>
      <Pressable onPress={() => undefined} style={[styles.overlayCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <ScrollView>
          <Text accessibilityRole="header" style={[styles.overlayTitle, { color: colors.ink }]}>Account</Text>
          <Text style={[styles.overlaySubtitle, { color: colors.subtleText }]}>{props.syncStatusLabel}</Text>
          <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>{actions.map((action) => <Pressable key={action.label} accessibilityRole="button" onPress={action.onPress}
            android_ripple={{ color: colors.rowTint }}
            style={({ pressed }) => [settingsRowStyle(colors), { minHeight: 50, justifyContent: "flex-start", overflow: "hidden" },
              pressed && { backgroundColor: colors.rowTint }]}>
            <SymbolView style={symbolFrame} name={action.icon} tintColor={"destructive" in action ? colors.orangeInk : colors.navyInk} size={20} />
            <Text style={{ color: colors.ink, flexShrink: 1, fontWeight: "500" }}>{action.label}</Text>
          </Pressable>)}</View>
        </ScrollView>
      </Pressable>
    </Pressable>
  </Modal>;
}
