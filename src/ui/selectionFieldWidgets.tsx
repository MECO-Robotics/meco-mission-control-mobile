import { EditorPendingContext } from "./editorWidgets";
import { memo, useCallback, useContext, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import { Text, useTranslation } from "../i18n";
import { getResponsiveMetrics, scaleFont } from "./responsive";
import { statusToneColors } from "../theme";
import { statusToneLabelStyles, statusToneStyles, styles } from "./styles";
import { explicitStatusPillTones } from "./statusPillTones";
import { useAppTheme } from "./themeContext";
import type { Option, SummaryChipData } from "./types";
import { getStatusGroup } from "./helpers";

const OPTION_BATCH_SIZE = 30;

const DropdownOption = memo(function DropdownOption({ id, name, selected, onChoose }: Option & {
  selected: boolean;
  onChoose: (id: string) => void;
}) {
  const pending = useContext(EditorPendingContext);
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: pending }}
      disabled={pending}
      onPress={() => onChoose(id)}
      style={[styles.dropdownOption, selected && { backgroundColor: colors.navySurface }]}
    >
      <Text style={[styles.dropdownOptionLabel, { color: selected ? colors.navyInk : colors.ink }]}>
        {name}
      </Text>
    </Pressable>
  );
});

export function DropdownField({
  label,
  options,
  value,
  onChange,
  placeholder = "Select an option",
  clearLabel,
}: {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  clearLabel?: string;
}) {
  const pending = useContext(EditorPendingContext);
  const [visibleCount, setVisibleCount] = useState(0);
  const isOpen = visibleCount > 0;
  const { t } = useTranslation();
  const { colors: themeColors } = useAppTheme();
  const selectedOption = options.find((option) => option.id === value);
  // Editor menus sit inside a vertical scroll view. Append options as the user nears the end.
  const menuOptions = options.slice(0, visibleCount);
  if (isOpen && clearLabel) menuOptions.unshift({ id: "", name: clearLabel });
  const hasMore = visibleCount < options.length;
  const showMore = () => setVisibleCount(visibleCount + OPTION_BATCH_SIZE);
  const selectedLabel = selectedOption?.name ?? (!value && clearLabel ? clearLabel : placeholder);

  const chooseOption = useCallback((optionId: string) => {
    onChange(optionId);
    setVisibleCount(0);
  }, [onChange]);

  return (
    <View style={styles.modalField}>
      <Text style={[styles.modalFieldLabel, { color: themeColors.subtleText }]}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen, disabled: pending }}
        disabled={pending}
        accessibilityLabel={`${t(label)}: ${t(selectedLabel)}`}
        onPress={() => setVisibleCount(visibleCount || OPTION_BATCH_SIZE)}
        style={[
          styles.dropdownButton,
          { backgroundColor: themeColors.canvas, borderColor: themeColors.border },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.dropdownButtonLabel,
            {
              color:
                selectedOption || (!value && clearLabel) ? themeColors.ink : themeColors.subtleText,
            },
          ]}
        >
          {selectedLabel}
        </Text>
        <Text style={[styles.dropdownChevron, { color: themeColors.subtleText }]}>v</Text>
      </Pressable>

      {isOpen ? (
        <View
          style={[
            styles.dropdownMenu,
            { backgroundColor: themeColors.surface, borderColor: themeColors.border },
          ]}
        >
          <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled
            onScroll={hasMore ? ({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => {
              if (contentOffset.y + 2 * layoutMeasurement.height >= contentSize.height) showMore();
            } : undefined}
          >
            {menuOptions.map(({ id, name }) => (
              <DropdownOption key={id || "empty"} id={id} name={name}
                selected={id === value || (!id && !value)} onChoose={chooseOption} />
            ))}
            {hasMore && (
              <Pressable accessibilityRole="button" disabled={pending} style={styles.dropdownOption} onPress={showMore}>
                <Text style={[styles.dropdownOptionLabel, { color: themeColors.ink }]}>Show more</Text>
              </Pressable>
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

export function SummaryRow({ chips }: { chips: SummaryChipData[] }) {
  const { width } = useWindowDimensions();
  const metrics = getResponsiveMetrics(width);
  const { colors: themeColors } = useAppTheme();
  const compact = metrics.isCompact;

  return (
    <View style={[styles.summaryRow, compact && { gap: 5 }]}>
      {chips.map((chip) => (
        <View
          key={chip.label}
          style={[
            styles.summaryChip,
            {
              backgroundColor: themeColors.canvas,
              borderColor: themeColors.border,
              minWidth: compact ? 86 : 104,
              paddingVertical: compact ? 4 : 8,
              paddingHorizontal: compact ? 6 : 10,
            },
          ]}
        >
          <Text
            style={[
              styles.summaryChipLabel,
              { color: themeColors.subtleText, fontSize: compact ? 11 : scaleFont(10, metrics) },
            ]}
          >
            {chip.label}
          </Text>
          <Text
            style={[
              styles.summaryChipValue,
              { color: themeColors.ink, fontSize: scaleFont(18, metrics) },
              compact && { marginTop: 0, fontSize: 16 },
            ]}
          >
            {chip.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function StatusPill({ label, value }: { label: string; value: string }) {
  const group = getStatusGroup(value);
  const { width } = useWindowDimensions();
  const metrics = getResponsiveMetrics(width);
  const { mode } = useAppTheme();
  const tone = statusToneColors[group];
  const explicitTone = mode === "dark"
    ? { backgroundColor: tone.darkSurface, color: tone.darkInk }
    : explicitStatusPillTones[value];

  return (
    <View
      style={[
        styles.statusPill,
        explicitTone ? { backgroundColor: explicitTone.backgroundColor } : statusToneStyles[group],
      ]}
    >
      <Text
        style={[
          styles.statusPillLabel,
          { fontSize: scaleFont(12, metrics) },
          explicitTone ? { color: explicitTone.color } : statusToneLabelStyles[group],
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({ text }: { text: string }) {
  const { colors: themeColors } = useAppTheme();

  return (
    <View
      style={[
        styles.emptyStateWrap,
        { backgroundColor: themeColors.canvas, borderColor: themeColors.border },
      ]}
    >
      <Text style={[styles.emptyStateText, { color: themeColors.subtleText }]}>{text}</Text>
    </View>
  );
}
