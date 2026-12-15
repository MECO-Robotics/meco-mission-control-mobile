import { ActionButton } from "../../ui/ActionButton";
import { EmptyState } from "../../ui/ui";
import type { AppScreenProps } from "../types";

type Props = {
  subject: string;
  browse: { hasActiveFilters: boolean; resetFilters: () => void };
  responsiveStyles: AppScreenProps["appResponsiveStyles"];
};

export function InventoryEmptyState({ subject, browse, responsiveStyles }: Props) {
  if (!browse.hasActiveFilters) return <EmptyState text={`No ${subject} yet.`} />;
  return <>
    <EmptyState text={`No ${subject} match the current filters.`} />
    <ActionButton accessibilityRole="button" onPress={browse.resetFilters} variant="quick" responsiveStyles={responsiveStyles}>
      Reset filters
    </ActionButton>
  </>;
}
