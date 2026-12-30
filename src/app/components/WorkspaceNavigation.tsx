import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { SymbolView } from "expo-symbols";
import { Text } from "../../i18n";
import type { AppThemeColors, AppThemeName } from "../../theme";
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
  return (
    <View style={ios && styles.floating} pointerEvents="box-none"
      onLayout={ios ? event => onHeight(event.nativeEvent.layout.height) : undefined}>
      <View accessibilityRole="tablist" style={[styles.bar, ios && styles.capsule,
        !glass && { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }]}>
        {glass && <GlassView testID="workspace-glass" pointerEvents="none" colorScheme={mode} glassEffectStyle="regular"
          style={[StyleSheet.absoluteFill, styles.capsule]} />}
        {NAVIGATION.map(item => {
          const active = selected === item.value;
          const ink = active ? colors.navyInk : colors.bodyText;
          return <Pressable key={item.value} accessibilityRole="tab" accessibilityLabel={item.label}
            accessibilityState={{ selected: active }} onPress={() => onSelect(item)}
            style={({ pressed }) => [styles.tab, ios && active && { backgroundColor: colors.navySurface },
              pressed && { backgroundColor: colors.rowTint }]}>
            <View accessible={false} importantForAccessibility="no-hide-descendants"
              style={[styles.icon, !ios && active && { backgroundColor: colors.navySurface }]}>
              <SymbolView name={icons[item.value]} size={ios ? 22 : 24} tintColor={ink} />
            </View>
            <Text style={[styles.label, { color: ink, fontWeight: active ? "700" : "500" }]}>{item.label}</Text>
          </Pressable>;
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  floating: { position: "absolute", bottom: 0, left: 0, right: 0, padding: 8, alignItems: "center" },
  bar: { flexDirection: "row", padding: ios ? 5 : 6, width: "100%" },
  capsule: { borderRadius: 36, borderCurve: "continuous", maxWidth: 540 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 30, minHeight: ios ? 54 : 64, paddingVertical: 4, gap: 2 },
  icon: { width: "85%", maxWidth: 64, height: ios ? 26 : 32, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  label: { fontSize: ios ? 11 : 12, textAlign: "center" },
});
