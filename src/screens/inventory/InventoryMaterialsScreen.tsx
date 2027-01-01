import { useWindowDimensions, View } from "react-native";
import { styles } from "../../ui/styles";
import { getResponsiveMetrics } from "../../ui/responsive";
import { usePagination } from "../../ui/usePagination";
import { useCallback, useMemo, useState } from "react";
import { randomUUID } from "expo-crypto";
import { StockMovementEditor } from "./StockMovementEditor";
import { InventoryEmptyState } from "./InventoryEmptyState";
import { ActionButton } from "../../ui/ActionButton";
import { BinScanner } from "./BinScanner";
import { MaterialCards } from "./MaterialCards";

import {
  MATERIAL_CATEGORY_OPTIONS,
  SUBVIEW_INTERACTION_GUIDANCE,
} from "../../ui/constants";
import {
  FilterToolbar,
  InteractionNote,
  OptionChipRow,
  SearchField,
  SummaryRow,
  WorkspacePanel,
} from "../../ui/ui";

import type { AppScreenProps } from "../types";

export function InventoryMaterialsScreen(props: AppScreenProps) {
  const {
    appResponsiveStyles,
    materialsBrowse,
    materialTransactions,
    projects,
    tasks,
    mutate,
    openCreatePurchaseEditor,
    openMaterialRestockEditor,
  } = props;
  const { isCompact } = getResponsiveMetrics(useWindowDimensions().width);
  const [showFilters, setShowFilters] = useState(false);
  const isToolsView = materialsBrowse.kind === "tools";
  const { filters, updateFilters, rows: visibleRows, summary } = materialsBrowse;
  const activeFilters = filters.stock !== "all" || filters.category !== "all";
  const showBreakdown = !isCompact || showFilters;
  const page = usePagination(visibleRows.length, [materialsBrowse.kind, filters], materialsBrowse.kind);
  const pageRows = useMemo(() => visibleRows.slice(page.start, page.end), [visibleRows, page.start, page.end]);
  const [movement, setMovement] = useState<{ materialId: string; operationId: string } | null>(null);
  const openMovement = useCallback((materialId: string) => {
    setMovement({ materialId, operationId: randomUUID() });
  }, []);
  const selectedMaterial = movement && visibleRows.some((row) => row.id === movement.materialId)
    ? props.materials.find((material) => material.id === movement.materialId) : null;
  if (movement && !selectedMaterial) setMovement(null);
  return (
    <WorkspacePanel
      title={isCompact ? (isToolsView ? "Tools" : "Materials") : isToolsView ? "Tools manager" : "Materials manager"}
      subtitle={isToolsView ? "Reusable shop tools and equipment with auditable count adjustments." : "Rollup view for fabrication stock, purchases, and reorder signals."}
      actions={
        <ActionButton
          onPress={openCreatePurchaseEditor}
          variant="primary"
          responsiveStyles={appResponsiveStyles}
        >
          Restock
        </ActionButton>
      }
    >
      <BinScanner
        key={materialsBrowse.kind}
        tools={isToolsView}
        materials={props.materials}
        onMatch={id => {
          setShowFilters(false);
          updateFilters({ search: "#" + id, category: "all", stock: "all" });
        }}
      />
      <FilterToolbar>
        <View style={[styles.queueRowHeader, isCompact && styles.compactStockRow]}>
          <View style={isCompact ? styles.compactStockPrimary : styles.queueRowPrimaryText}>
            <SearchField
              onChangeText={(value) => updateFilters({ search: value })}
              placeholder={`Search ${isToolsView ? "tools" : "materials"}`}
              value={filters.search}
            />
          </View>
          {isCompact && (
            <ActionButton accessibilityRole="button" accessibilityState={{ expanded: showFilters }}
              variant="quick" responsiveStyles={appResponsiveStyles} onPress={() => setShowFilters(!showFilters)}>
              {showFilters ? "Hide filters" : activeFilters ? "Filters active" : "Filters"}
            </ActionButton>
          )}
        </View>
        {showBreakdown && <OptionChipRow
          allLabel="All categories"
          onChange={(value) => updateFilters({ category: value })}
          options={MATERIAL_CATEGORY_OPTIONS.filter((option) => (option.id === "tool") === isToolsView)}
          value={filters.category}
        />}

        {showBreakdown && <OptionChipRow
          allLabel="All stock"
          onChange={(value) => updateFilters({ stock: value })}
          options={[
          { id: "ok", name: "Stock OK" },
          { id: "low", name: "Low stock" },
          { id: "unknown", name: "Missing count or reorder point" },
          ]}
          value={filters.stock}
        />}
      </FilterToolbar>

      {showBreakdown && <SummaryRow
        chips={[
          { label: `Visible ${isToolsView ? "tools" : "materials"}`, value: String(visibleRows.length) },
          { label: isToolsView ? "Count unknown" : "Low stock", value: String(isToolsView ? visibleRows.filter((row) => row.onHand === null).length : summary.lowStockCount) },
          { label: isToolsView ? "Movement history" : "Restock suggested", value: String(isToolsView ? materialTransactions.filter((entry) => props.materials.some((material) => material.category === "tool" && material.id === entry.materialId)).length : summary.suggestedRestockCount) },
        ]}
      />}

      <MaterialCards compact={isCompact} canMentorApprove={props.canMentorApprove} stockMovementOwner={props.stockMovementOwner}
        mutate={mutate} materials={props.materials} rows={pageRows} isToolsView={isToolsView} onRecordMovement={openMovement}
        materialTransactions={materialTransactions} appResponsiveStyles={appResponsiveStyles}
        membersById={props.membersById} taskById={props.taskById} projectsById={props.projectsById}
        purchaseItems={props.purchaseItems} openMaterialRestockEditor={openMaterialRestockEditor} />

      {page.controls}
      {visibleRows.length === 0 ? (
        <InventoryEmptyState subject={isToolsView ? "tools" : "materials"} browse={materialsBrowse} responsiveStyles={appResponsiveStyles} />
      ) : null}

      <InteractionNote steps={SUBVIEW_INTERACTION_GUIDANCE.materials} />
      {movement && selectedMaterial && <StockMovementEditor key={JSON.stringify([props.stockMovementOwner, movement.operationId])} owner={props.stockMovementOwner} operationId={movement.operationId}
        transactions={materialTransactions} selectedMaterial={selectedMaterial}
        tasks={tasks} projects={projects} mutate={mutate} onClose={() => setMovement((current) => current === movement ? null : current)} />}
    </WorkspacePanel>
  );
}
