import { ReceivePurchase } from "./ReceivePurchase";
import { getResponsiveMetrics } from "../../ui/responsive";
import { usePagination } from "../../ui/usePagination";
import { InventoryEmptyState } from "./InventoryEmptyState";
import { ActionButton } from "../../ui/ActionButton";
import { useState } from "react";
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "../../i18n";
import { PURCHASE_APPROVAL_OPTIONS, PURCHASE_STATUS_OPTIONS, SUBVIEW_INTERACTION_GUIDANCE } from "../../ui/constants";
import { styles } from "../../ui/styles";
import { FilterToolbar, InteractionNote, OptionChipRow, SearchField, StatusPill, WorkspacePanel } from "../../ui/ui";
import { purchaseQuantities } from "./purchaseQuantities";
import type { PurchaseOrderStatus } from "../../types/domain";
import type { AppScreenProps } from "../types";

const nextStatus: Partial<Record<PurchaseOrderStatus, PurchaseOrderStatus>> = { "not-ordered": "ordered", ordered: "shipped", shipped: "delivered" };

export function InventoryPurchasesScreen(props: AppScreenProps) {
  const { purchaseBrowse, appResponsiveStyles, approvePurchaseItem, canMentorApprove, editTagStyle, taskById, openCreatePurchaseEditor, openEditPurchaseEditor, themeColors, transitionPurchaseItem } = props;
  const { filters, updateFilters, rows, vendorOptions, vendorName, hasActiveFilters, resetFilters } = purchaseBrowse;
  const { isCompact } = getResponsiveMetrics(useWindowDimensions().width);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const page = usePagination(rows.length, filters, "purchases");
  const closeFilters = () => setFiltersVisible(false);
  return <WorkspacePanel title="Purchasing" subtitle="Commercial records are linked to procurement Tasks; quotes, approvals, orders, cost, and delivery live here." actions={<View style={styles.taskQueueHeaderActions}><ActionButton accessibilityRole="button" onPress={() => setFiltersVisible(true)} variant="primary" responsiveStyles={appResponsiveStyles}>Filters</ActionButton><ActionButton onPress={openCreatePurchaseEditor} variant="primary" responsiveStyles={appResponsiveStyles}>Add</ActionButton></View>}>
    {rows.slice(page.start, page.end).map((item) => {
      const task = item.taskId ? taskById[item.taskId] : undefined;
      const quote = item.quotes.find((candidate) => candidate.id === item.selectedQuoteId);
      const action = nextStatus[item.orderStatus];
      const receipts = item.receipts ?? [];
      const { received, remaining } = purchaseQuantities(item);
      const expanded = !isCompact || expandedId === item.id;
      const showQuote = expanded || item.orderStatus === "not-ordered";
      const meta = [styles.queueMetaLine, appResponsiveStyles.metaLine];
      const price = quote?.amount ? `${quote.amount.currency ?? ""} ${quote.amount.amount.toFixed(2)}` : "Not quoted";
      const vendor = quote ? vendorName(quote.vendorId) : "Not selected";
      const reference = item.purchaseOrderNumber || item.trackingNumber;
      return <View key={item.id} style={[styles.queueRowCard, appResponsiveStyles.rowCard]}>
        <Pressable disabled={Boolean(item.sourceReference)} onPress={() => openEditPurchaseEditor(item)}>
          <View style={styles.queueRowHeader}>
            <View style={styles.queueRowPrimaryText}>
              <Text style={[styles.queueRowTitle, appResponsiveStyles.rowTitle]}>{item.title}</Text>
              {(showQuote || !task?.title || item.sourceReference) && (
                <Text style={[styles.queueRowSubtitle, appResponsiveStyles.rowSubtitle]}>
                  {task?.title ? `Task: ${task.title}` : item.sourceReference ? `Historical source record · ${item.sourceStatus ?? "status unknown"}` : "Task: Missing linked Task"}
                </Text>
              )}
            </View>
            <Text style={editTagStyle}>{item.sourceReference ? "SOURCE" : "VIEW"}</Text>
          </View>
          {expanded ? <>
            <Text style={meta}>Qty {item.quantity ?? "Unknown"} | Quote {price}</Text>
            <Text style={meta}>Vendor {vendor} | Purchase order {item.purchaseOrderNumber ?? "not recorded"}</Text>
            {item.trackingNumber ? <Text selectable style={meta}>Tracking {item.trackingNumber}</Text> : null}
            <Text style={meta}>Received {received} of {item.quantity ?? "unknown"} | {remaining === null ? "remaining unknown" : `${remaining} remaining`}</Text>
            {receipts.map((receipt) => <Text key={receipt.id} style={meta}>{receipt.location} · {receipt.quantity} received · {receipt.receivedAt ?? "date not recorded"}</Text>)}
          </> : (
            <Text style={meta}>
              {showQuote ? `Qty ${item.quantity ?? "Unknown"} · ${vendor} · ${price}` : `Received ${received} of ${item.quantity ?? "unknown"}`}
              {reference ? ` · ${reference}` : ""}
            </Text>
          )}
          <View style={styles.queuePillRow}>
            <StatusPill label={item.approvalStatus} value={item.approvalStatus} />
            <StatusPill label={item.orderStatus} value={item.orderStatus} />
          </View>
        </Pressable>
        <View style={styles.quickActionRow}>
          {canMentorApprove && <ReceivePurchase compact={isCompact} item={item} owner={props.stockMovementOwner} mutate={props.mutate}
            material={item.materialId ? props.materials.find(material => material.id === item.materialId) : undefined} />}
          {canMentorApprove && quote && item.orderStatus === "not-ordered" && item.approvalStatus === "pending" && (
            <Pressable onPress={() => approvePurchaseItem(item, true)} style={[styles.quickActionButton, appResponsiveStyles.quickActionButton, styles.quickActionButtonPrimary]}>
              <Text style={styles.quickActionButtonPrimaryLabel}>Approve</Text>
            </Pressable>
          )}
          {canMentorApprove && action && (action !== "ordered" || item.approvalStatus === "approved") && (
            <ActionButton onPress={() => transitionPurchaseItem(item, action)} variant="quick" responsiveStyles={appResponsiveStyles}>Mark {action}</ActionButton>
          )}
          {isCompact && (
            <ActionButton accessibilityRole="button" accessibilityState={{ expanded }}
              onPress={() => setExpandedId(expanded ? null : item.id)} variant="quick" responsiveStyles={appResponsiveStyles}>
              {expanded ? "Hide" : "Details"}
            </ActionButton>
          )}
        </View>
      </View>;
    })}
    {page.controls}
    {!filtersVisible && rows.length === 0 ? <InventoryEmptyState subject="purchase items" browse={purchaseBrowse} responsiveStyles={appResponsiveStyles} /> : null}
    <InteractionNote steps={SUBVIEW_INTERACTION_GUIDANCE.purchases} />
    <Modal animationType="fade" onRequestClose={closeFilters} transparent visible={filtersVisible}>
      <Pressable style={styles.modalScrim} onPress={closeFilters}>
        <Pressable style={[styles.modalCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
          <Text style={[styles.modalTitle, { color: themeColors.ink }]}>Filters</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            <FilterToolbar>
              <SearchField onChangeText={(search) => updateFilters({ search })} placeholder="Search item, PO or tracking number" value={filters.search} />
              <OptionChipRow allLabel="All order states" onChange={(orderStatus) => updateFilters({ orderStatus })} options={PURCHASE_STATUS_OPTIONS} value={filters.orderStatus} />
              <OptionChipRow allLabel="All vendors" onChange={(vendorId) => updateFilters({ vendorId })} options={vendorOptions} value={filters.vendorId} />
              <OptionChipRow allLabel="All approvals" onChange={(approval) => updateFilters({ approval })} options={PURCHASE_APPROVAL_OPTIONS} value={filters.approval} />
            </FilterToolbar>
          </ScrollView>
          <View style={styles.quickActionRow}>
            {hasActiveFilters && <ActionButton accessibilityRole="button" onPress={resetFilters} variant="quick" responsiveStyles={appResponsiveStyles}>Reset filters</ActionButton>}
            <ActionButton accessibilityRole="button" onPress={closeFilters} variant="primary" responsiveStyles={appResponsiveStyles}>
              {`Show results (${rows.length})`}
            </ActionButton>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  </WorkspacePanel>;
}
