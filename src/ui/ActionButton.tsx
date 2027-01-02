import { Pressable, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from "react-native";

import { Text } from "../i18n";
import { expressive } from "./responsive";
import { useAppTheme } from "./themeContext";
import { styles } from "./styles";

type ActionStyles = {
  primaryAction?: StyleProp<ViewStyle>;
  primaryActionLabel?: StyleProp<TextStyle>;
  quickActionButton?: StyleProp<ViewStyle>;
  quickActionButtonLabel?: StyleProp<TextStyle>;
};

// Screens own eligibility and commands; this component owns the shared visual treatment.
export function ActionButton({
  children,
  icon,
  variant,
  responsiveStyles,
  ...props
}: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode;
  icon?: React.ReactNode;
  variant: "primary" | "quick";
  responsiveStyles: ActionStyles;
}) {
  const { colors, mode } = useAppTheme();
  const primary = variant === "primary";
  const buttonStyle = variant === "primary" ? "primaryAction" : "quickActionButton";
  const labelStyle = variant === "primary" ? "primaryActionLabel" : "quickActionButtonLabel";
  return (
    <Pressable accessibilityRole="button" {...props} android_ripple={{ color: colors.rowTint }}
      style={({ pressed }) => [
        styles[buttonStyle],
        !primary && { backgroundColor: colors.surface, borderColor: colors.border },
        responsiveStyles[buttonStyle],
        { overflow: "hidden", maxWidth: "100%" },
        !!icon && { flexDirection: "row", gap: 6, flexGrow: 1 },
        primary && mode === "dark" && { backgroundColor: colors.navyInk },
        expressive && !primary && { backgroundColor: colors.navySurface, borderWidth: 0, borderRadius: 16 },
        pressed && (expressive ? { borderRadius: 10 } : { opacity: 0.7 }),
      ]}>
      {icon}
      <Text style={[styles[labelStyle], { flexShrink: 1, textAlign: "center" },
        !primary && { color: colors.navyInk }, responsiveStyles[labelStyle],
        primary && mode === "dark" && { color: colors.canvas }]}>{children}</Text>
    </Pressable>
  );
}
