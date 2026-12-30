import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import { Text } from "../i18n";
import { getResponsiveMetrics, scaleFont } from "./responsive";
import { styles } from "./styles";
import { useAppTheme } from "./themeContext";

export function WorkspacePanel({
  title,
  subtitle,
  actions,
  children,
  keepSubtitleVisible = false,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  children: ReactNode;
  keepSubtitleVisible?: boolean;
}) {
  const { width } = useWindowDimensions();
  const metrics = getResponsiveMetrics(width);
  const { colors: themeColors } = useAppTheme();

  const [expanded, setExpanded] = useState(false);
  const heading = (
    <Text accessibilityRole="header" style={[styles.panelTitle, {
      color: themeColors.ink, fontSize: scaleFont(18, metrics), flexShrink: 1,
    }]}>{title}</Text>
  );
  const description = (
    <Text style={[styles.panelSubtitle, {
      color: themeColors.subtleText, fontSize: scaleFont(13, metrics), lineHeight: scaleFont(18, metrics),
    }]}>{subtitle}</Text>
  );
  return (
    <View style={[styles.panel, {
      backgroundColor: themeColors.surface, borderColor: themeColors.border,
      marginHorizontal: metrics.gutter, padding: metrics.panelPadding,
    }]}>
      <View style={[styles.panelHeader, metrics.isCompact && styles.panelHeaderCompact]}>
        {!metrics.isCompact ? <View style={styles.panelHeaderCopy}>{heading}{description}</View>
          : keepSubtitleVisible ? <View style={styles.panelDisclosure}>{heading}</View>
          : <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded }}
              onPress={() => setExpanded(value => !value)} style={styles.panelDisclosure}>
              {heading}
              <Text style={{ color: themeColors.subtleText }}>{expanded ? "▴" : "▾"}</Text>
            </Pressable>}
        {actions ? <View style={[styles.panelActions, metrics.isCompact && styles.panelActionsCompact]}>{actions}</View> : null}
      </View>
      {metrics.isCompact && (keepSubtitleVisible || expanded) && description}
      <View style={[styles.panelContent, metrics.isCompact && { marginTop: 6, gap: 6 }]}>{children}</View>
    </View>
  );
}

export function SectionTabs<T extends string>({
  activeValue,
  onChange,
  options,
  inline = false,
}: {
  inline?: boolean;
  activeValue: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  const { width } = useWindowDimensions();
  const metrics = getResponsiveMetrics(width);
  const { colors: themeColors } = useAppTheme();
  const scroll = useRef<ScrollView>(null);
  const frames = useRef(new Map<T, number>());
  const reveal = useCallback(() => {
    const x = frames.current.get(activeValue);
    if (x !== undefined) scroll.current?.scrollTo({ x: Math.max(0, x - width / 5), animated: false });
  }, [activeValue, width]);
  useEffect(reveal, [reveal]);
  return (
    <View accessibilityRole="tablist" style={inline && { flex: 1, minWidth: 0 }}>
      <ScrollView
        ref={scroll}
        onContentSizeChange={reveal}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.sectionTabsRow, { paddingHorizontal: metrics.gutter }, inline && { paddingTop: 0, gap: 5 }]}
      >
        {options.map((option) => {
          const isActive = option.value === activeValue;

          return (
            <Pressable
              key={option.value}
              onLayout={({ nativeEvent }) => {
                frames.current.set(option.value, nativeEvent.layout.x);
                if (isActive) reveal();
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: isActive }}
              onPress={() => onChange(option.value)}
              style={[
                styles.sectionTab,
                {
                  backgroundColor: themeColors.surface,
                  borderColor: themeColors.border,
                  paddingHorizontal: metrics.chipPaddingHorizontal + (inline ? 0 : 4),
                  paddingVertical: metrics.chipPaddingVertical,
                  minHeight: Platform.OS === "android" ? 48 : 44,
                  justifyContent: "center",
                },
                isActive && [styles.sectionTabActive, { backgroundColor: themeColors.navySurface }],
                Platform.OS === "android" && { borderRadius: isActive ? 24 : 14, borderWidth: 0 },
              ]}
            >
              <Text
                style={[
                  styles.sectionTabLabel,
                  { color: themeColors.subtleText, fontSize: scaleFont(13, metrics) },
                  isActive && [styles.sectionTabLabelActive, { color: themeColors.navyInk }],
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export { FilterToolbar, SearchField, OptionChipRow } from "./selectionWidgets";
export { DropdownField, SummaryRow, StatusPill, EmptyState } from "./selectionFieldWidgets";
export { InteractionNote, AdvancedOptions, EditorModal } from "./editorWidgets";
export { ModalField, ToggleField } from "./editorFieldWidgets";
