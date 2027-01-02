import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import { Text } from "../../i18n";
import type { AppThemeColors, AppThemeName } from "../../theme";
import { symbolFrame } from "../../ui/styles";
import { expressive } from "../../ui/responsive";
import { GlassTabTrack } from "./GlassTabTrack";
import { NAVIGATION } from "../navigation";

const icons = {
  home: { ios: "house.fill", android: "home" },
  work: { ios: "checklist", android: "assignment" },
  team: { ios: "person.2.fill", android: "groups" },
  resources: { ios: "shippingbox.fill", android: "inventory_2" },
} as const;
const ios = Platform.OS === "ios";

function useLiquidGlass() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!ios || !isGlassEffectAPIAvailable() || !isLiquidGlassAvailable()) return;
    let pending = true;
    const subscription = AccessibilityInfo.addEventListener("reduceTransparencyChanged", reduced => {
      pending = false;
      setEnabled(!reduced);
    });
    AccessibilityInfo.isReduceTransparencyEnabled().then(reduced => {
      if (pending) setEnabled(!reduced);
    }).catch(() => {
      if (pending) setEnabled(false);
    });
    return () => {
      pending = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}

export function WorkspaceNavigation({ colors, mode, selected, onSelect, onHeight }: {
  colors: AppThemeColors;
  mode: AppThemeName;
  selected: typeof NAVIGATION[number]["value"];
  onSelect: (section: typeof NAVIGATION[number]) => void;
  onHeight: (height: number) => void;
}) {
  const glass = useLiquidGlass();
  const classic = !glass && !expressive;
  const selectedInk = classic && mode === "light" ? colors.blue : colors.navyInk;
  const inactiveInk = classic ? colors.goldInk : colors.bodyText;
  const tabs = NAVIGATION.map(item => {
    const active = selected === item.value;
    const ink = active ? selectedInk : inactiveInk;
    return <Pressable key={item.value} accessibilityRole="tab" accessibilityLabel={item.label}
      accessibilityState={{ selected: active }} onPress={() => onSelect(item)}
      style={({ pressed }) => [styles.tab, classic ? styles.classicTab : styles.roundTab,
        classic && active && { borderTopColor: selectedInk },
        !glass && pressed && { backgroundColor: colors.rowTint }]}>
      <View accessible={false} importantForAccessibility="no-hide-descendants"
        style={[styles.icon, expressive && active && { backgroundColor: colors.navySurface }]}>
        <SymbolView style={symbolFrame} name={icons[item.value]} size={ios ? 22 : 24} tintColor={ink} />
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color: ink, fontWeight: active ? "700" : "500" }]}>{item.label}</Text>
    </Pressable>;
  });
  return (
    <SafeAreaView edges={["bottom"]} testID="workspace-navigation" pointerEvents="box-none"
      style={glass ? styles.floating : [styles.docked, { backgroundColor: colors.surface }]}
      onLayout={event => onHeight(glass ? event.nativeEvent.layout.height : 0)}>
      <View accessibilityRole="tablist" style={[styles.bar,
        glass ? styles.capsule : { padding: expressive ? 6 : 0, borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
        {glass && <GlassView testID="workspace-glass" pointerEvents="none" colorScheme={mode} glassEffectStyle="regular"
          style={[StyleSheet.absoluteFill, styles.capsule]} />}
        {glass ? (
          <GlassTabTrack count={NAVIGATION.length} selected={NAVIGATION.findIndex(item => item.value === selected)}
            tint={colors.navySurface} onSelect={index => onSelect(NAVIGATION[index])}>
            {tabs}
          </GlassTabTrack>
        ) : tabs}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  docked: { position: "relative" },
  floating: { position: "absolute", bottom: 0, left: 0, right: 0, padding: 8, alignItems: "center" },
  bar: { flexDirection: "row", width: "100%" },
  capsule: { padding: 5, borderRadius: 36, borderCurve: "continuous", maxWidth: 540 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 4, gap: 2 },
  classicTab: { minHeight: ios ? 48 : 56, borderTopWidth: 3, borderTopColor: "transparent" },
  roundTab: { borderRadius: 30, minHeight: ios ? 54 : 64 },
  icon: { width: "85%", maxWidth: 64, minHeight: ios ? 26 : 32, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  label: { fontSize: ios ? 11 : 12, textAlign: "center" },
});
