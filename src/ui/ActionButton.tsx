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
    <Pressable accessibilityRole="button" {...props} style={[styles[buttonStyle], responsiveStyles[buttonStyle]]}>
      <Text style={[styles[labelStyle], responsiveStyles[labelStyle]]}>{children}</Text>
    </Pressable>
  );
}
