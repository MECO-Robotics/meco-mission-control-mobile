import { ReceivePurchase } from "./ReceivePurchase";
import { memo, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "../../i18n";
import { capitalize } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import type { MaterialTransaction } from "../../types/domain";
import type { MaterialRollup } from "../../ui/types";
import { ActionButton } from "../../ui/ActionButton";
import { StatusPill } from "../../ui/ui";
import type { AppScreenProps } from "../types";

type Props = Pick<AppScreenProps, "canMentorApprove" | "stockMovementOwner" | "mutate" | "materials" | "materialTransactions" | "appResponsiveStyles" | "membersById" | "taskById" |
  "projectsById" | "purchaseItems" | "openMaterialRestockEditor"> & {
  compact: boolean;
  rows: MaterialRollup[];
  isToolsView: boolean;
  onRecordMovement: (id: string) => void;
};

const noHistory: readonly MaterialTransaction[] = [];
type CardProps = Omit<Props, "rows" | "materialTransactions"> & {
  row: MaterialRollup;
  history: readonly MaterialTransaction[];
  expanded: boolean;
  onShowHistory: (id: string | null) => void;
};

const MaterialCard = memo(function MaterialCard(props: CardProps) {
  const { compact, row, history, expanded, onShowHistory, isToolsView, appResponsiveStyles, openMaterialRestockEditor, onRecordMovement } = props;
  const material = props.materials.find(item => item.id === row.id);
  const actions = (
    <View style={styles.quickActionRow}>
      <Pressable
        accessibilityRole="button"
        onPress={() => onRecordMovement(row.id)}
        style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, styles.quickActionButtonPrimary]}
      >
        <Text style={styles.quickActionButtonPrimaryLabel}>{isToolsView ? "Record adjustment" : "Record movement"}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => openMaterialRestockEditor(row)} style={[styles.quickActionButton, appResponsiveStyles.quickActionButton]}>
        <Text style={styles.quickActionButtonLabel}>{compact ? (row.suggestedOrderQuantity ? `Restock ${row.suggestedOrderQuantity}` : "Restock") : "Create purchase"}</Text>
      </Pressable>
      {compact && <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => onShowHistory(expanded ? null : row.id)}
        style={[styles.quickActionButton, appResponsiveStyles.quickActionButton]}>
        <Text style={styles.quickActionButtonLabel}>{expanded ? "Hide" : "Details"}</Text>
      </Pressable>}
    </View>
  );
  const stock = (
    <StatusPill
      label={row.onHand === null ? "Quantity unknown" : row.reorderPoint === null ? "No reorder point" : row.stock === "low" ? "Low stock" : "Stock OK"}
      value={row.stock === "low" ? "critical" : row.stock === "unknown" ? "pending" : "complete"}
    />
  );
  return (
    <View style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
      <View style={[styles.queueRowHeader, compact && styles.compactStockRow]}>
        <View style={compact ? styles.compactStockPrimary : styles.queueRowPrimaryText}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{row.name}</Text>
          {compact && <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
            On hand {row.onHand ?? "Unknown"} {material?.unit}{material?.location ? ` · ${material.location}` : ""}
            {row.openPurchaseCount > 0 ? ` · Open purchases ${row.openPurchaseCount}${row.openPurchaseQuantity === null ? " · quantity unknown" : ""}` : ""}
          </Text>}
          {(!compact || expanded) && <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
            {capitalize(row.category)} · {material?.unit}
          </Text>}
        </View>
        {compact ? stock : actions}
      </View>
      {compact && actions}
      {(!compact || expanded) && <>
        <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
          {!compact && `On hand ${row.onHand ?? "Unknown"} | `}Reorder {row.reorderPoint ?? "Not set"}{!compact && row.location ? " · " + row.location : ""}
        </Text>
        <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
          Open purchases {row.openPurchaseQuantity ?? "quantity unknown"} across {row.openPurchaseCount} request{row.openPurchaseCount === 1 ? "" : "s"} | Suggested restock {row.suggestedOrderQuantity ?? "Unknown"}
        </Text>
      </>}
      {props.canMentorApprove && props.purchaseItems.filter(item => item.materialId === row.id && !item.partDefinitionId && item.kind !== "manufacturing-service").map(item =>
        <ReceivePurchase key={item.id} item={item} owner={props.stockMovementOwner} mutate={props.mutate}
          material={material} />)}
      {compact && expanded && <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>Stock history ({history.length})</Text>}
      {!compact && <Pressable accessibilityRole="button" onPress={() => onShowHistory(expanded ? null : row.id)}>
        <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
          {expanded ? "Hide" : "View"} stock history ({history.length})
        </Text>
      </Pressable>}
      {expanded ? history
        .slice()
        .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt))
        .map((entry) => (
          <Text key={entry.id} style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
            {entry.recordedAt} · {entry.movementType} · {entry.movementType === "physical-count" ? "Counted " + entry.countedQuantity : entry.quantityDelta === null ? "Quantity unknown" : `${entry.quantityDelta > 0 ? "+" : ""}${entry.quantityDelta}`} · {entry.reason} · {entry.actorMemberId ? props.membersById[entry.actorMemberId]?.name ?? entry.actorMemberId : "Unknown actor"}
            {entry.taskId ? ` · Task ${props.taskById[entry.taskId]?.title ?? entry.taskId}` : ""}
            {entry.projectId ? ` · Project ${props.projectsById[entry.projectId]?.name ?? entry.projectId}` : ""}
            {entry.purchaseItemId ? ` · Purchase ${props.purchaseItems.find((item) => item.id === entry.purchaseItemId)?.title ?? entry.purchaseItemId}` : ""}
            {entry.purchaseReceiptId ? ` · Receipt ${entry.purchaseReceiptId}` : ""}
          </Text>
        )) : null}

      {!compact && <View style={styles.queuePillRow}>
        {stock}
        {row.suggestedOrderQuantity !== null && row.suggestedOrderQuantity > 0 ? (
          <StatusPill label={`Order ${row.suggestedOrderQuantity}`} value="requested" />
        ) : null}
      </View>}
    </View>
  );
});

export const MaterialCards = memo(function MaterialCards({ rows, materialTransactions, ...cardProps }: Props) {
  const [historyMaterialId, setHistoryMaterialId] = useState<string | null>(null);
  const historyByMaterial = useMemo(() => {
    const groups = new Map<string, MaterialTransaction[]>();
    for (const transaction of materialTransactions) {
      const group = groups.get(transaction.materialId);
      if (group) group.push(transaction);
      else groups.set(transaction.materialId, [transaction]);
    }
    return groups;
  }, [materialTransactions]);
  return rows.map((row) => (
    <MaterialCard {...cardProps} key={row.id} row={row} expanded={row.id === historyMaterialId}
      history={historyByMaterial.get(row.id) ?? noHistory} onShowHistory={setHistoryMaterialId} />
  ));
});
