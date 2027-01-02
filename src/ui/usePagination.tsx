import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "../i18n";
import { useAppTheme } from "./themeContext";
import { styles } from "./styles";

const PAGE_SIZE = 30;

export function usePagination(total: number, filters: object, noun: string) {
  const { colors } = useAppTheme();
  const filterKey = JSON.stringify(filters);
  const [pagination, setPagination] = useState({ filterKey, page: 0 });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = pagination.filterKey === filterKey ? Math.min(pagination.page, pageCount - 1) : 0;
  if (pagination.filterKey !== filterKey || pagination.page !== page) setPagination({ filterKey, page });

  function button(label: string, target: number) {
    const disabled = target < 0 || target >= pageCount;
    return (
      <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
        accessibilityHint={noun} style={[styles.quickActionButton, { backgroundColor: colors.surface, borderColor: colors.border, minHeight: 48, justifyContent: "center" }]}
        onPress={() => setPagination({ filterKey, page: target })}>
        <Text>{label}</Text>
      </Pressable>
    );
  }

  return {
    start: page * PAGE_SIZE,
    end: (page + 1) * PAGE_SIZE,
    controls: pageCount > 1 ? (
      <View style={styles.quickActionRow}>
        {button("Previous page", page - 1)}
        <Text accessibilityLiveRegion="polite">Page {page + 1} of {pageCount} · {total} {noun}</Text>
        {button("Next page", page + 1)}
      </View>
    ) : null,
  };
}
