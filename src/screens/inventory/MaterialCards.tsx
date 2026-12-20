import { ReceivePurchase } from "./ReceivePurchase";
import { memo, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "../../i18n";
import { capitalize } from "../../ui/helpers";
import { styles } from "../../ui/styles";
import type { MaterialTransaction } from "../../types/domain";
import type { MaterialRollup } from "../../ui/types";
import { StatusPill } from "../../ui/ui";
import type { AppScreenProps } from "../types";

type Props = Pick<AppScreenProps, "canMentorApprove" | "stockMovementOwner" | "mutate" | "materials" | "materialTransactions" | "appResponsiveStyles" | "membersById" | "taskById" |
  "projectsById" | "purchaseItems" | "openMaterialRestockEditor"> & {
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
  const { row, history, expanded, onShowHistory, isToolsView, appResponsiveStyles, openMaterialRestockEditor, onRecordMovement } = props;
  return (
    <View style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
      <View style={styles.queueRowHeader}>
        <View style={styles.queueRowPrimaryText}>
          <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{row.name}</Text>
          <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
            {capitalize(row.category)} - vendor {row.vendor}
          </Text>
        </View>
        <View style={styles.quickActionRow}>
          <Pressable
            onPress={() => onRecordMovement(row.id)}
            style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, styles.quickActionButtonPrimary]}
          >
            <Text style={styles.quickActionButtonPrimaryLabel}>{isToolsView ? "Record adjustment" : "Record movement"}</Text>
          </Pressable>
          <Pressable onPress={() => openMaterialRestockEditor(row)} style={[styles.quickActionButton, appResponsiveStyles.quickActionButton]}>
            <Text style={styles.quickActionButtonLabel}>Create purchase</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
        On hand {row.onHand ?? "Unknown"} | Reorder {row.reorderPoint ?? "Not set"} | Open demand {row.openDemand}
      </Text>
      <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
        Open purchases {row.openPurchaseQuantity} across {row.openPurchaseCount} request{row.openPurchaseCount === 1 ? "" : "s"} | Suggested restock {row.suggestedOrderQuantity ?? "Unknown"}
      </Text>
      {props.canMentorApprove && props.purchaseItems.filter(item => item.materialId === row.id && !item.partDefinitionId && item.kind !== "manufacturing-service").map(item =>
        <ReceivePurchase key={item.id} item={item} owner={props.stockMovementOwner} mutate={props.mutate}
          material={props.materials.find(material => material.id === row.id)} />)}
      <Pressable accessibilityRole="button" onPress={() => onShowHistory(expanded ? null : row.id)}>
        <Text style={[styles.queueMetaLine, appResponsiveStyles.metaLine]}>
          {expanded ? "Hide" : "View"} stock history ({history.length})
        </Text>
      </Pressable>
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

      <View style={styles.queuePillRow}>
        <StatusPill
          label={row.stock === "unknown" ? "Quantity unknown" : row.stock === "low" ? "Low stock" : "Stock OK"}
          value={row.stock === "low" ? "critical" : "complete"}
        />
        {row.suggestedOrderQuantity !== null && row.suggestedOrderQuantity > 0 ? (
          <StatusPill label={`Order ${row.suggestedOrderQuantity}`} value="requested" />
        ) : null}
      </View>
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
