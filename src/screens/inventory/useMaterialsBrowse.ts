import { useBrowseFilters } from "../../ui/useBrowseFilters";
import { useMemo } from "react";
import type { Material, PurchaseItem } from "../../types/domain";
import type { MaterialRollup } from "../../ui/types";

import { isCountable, normalizeQuantity, purchaseQuantities } from "./purchaseQuantities";

type Filters = { search: string; category: string; stock: string };
type InventoryKind = "materials" | "tools";
type Inputs = { materials: Material[]; purchaseItems: PurchaseItem[]; kind?: InventoryKind };
const defaultFilters: Filters = { search: "", category: "all", stock: "all" };

export function useMaterialsBrowse({ materials, purchaseItems, kind = "materials" }: Inputs) {
  const materialFilters = useBrowseFilters(defaultFilters);
  const toolFilters = useBrowseFilters(defaultFilters);
  const browse = kind === "materials" ? materialFilters : toolFilters;
  const { filters } = browse;
  const resetAllFilters = () => {
    materialFilters.resetFilters();
    toolFilters.resetFilters();
  };
  const materialRollups = useMemo(() => {
    const rows: MaterialRollup[] = [];
    const incoming = new Map<string, { count: number; quantity: number | null }>();
    for (const item of purchaseItems) {
      if (item.sourceReference || !item.materialId || item.kind !== "cots-goods" || item.partDefinitionId || item.approvalStatus === "rejected" || item.orderStatus === "cancelled") continue;
      const { remaining } = purchaseQuantities(item);
      if (remaining === 0) continue;
      const totals = incoming.get(item.materialId) ?? { count: 0, quantity: 0 };
      totals.count += 1;
      totals.quantity = totals.quantity === null || remaining === null ? null : totals.quantity + remaining;
      incoming.set(item.materialId, totals);
    }

    for (const material of materials) {
      const totals = incoming.get(material.id);
      const openPurchaseQuantity = totals?.quantity === null ? null : normalizeQuantity(totals?.quantity ?? 0);
      const shortage = openPurchaseQuantity === null || material.onHandQuantity === null || material.reorderPoint === null ? null
        : Math.max(0, normalizeQuantity(material.reorderPoint - normalizeQuantity(material.onHandQuantity + openPurchaseQuantity)));
      rows.push({
        id: material.id,
        name: material.name,
        category: material.category,
        onHand: material.onHandQuantity,
        reorderPoint: material.reorderPoint,
        location: material.location,
        openPurchaseCount: totals?.count ?? 0,
        openPurchaseQuantity,
        suggestedOrderQuantity: shortage ? (isCountable(material) ? Math.ceil(shortage) : Math.max(1, shortage)) : shortage,
        stock: material.onHandQuantity === null || material.reorderPoint === null
          ? "unknown"
          : material.onHandQuantity <= material.reorderPoint ? "low" : "ok",
      });
    }

    return rows.sort((left, right) => left.name.localeCompare(right.name));
  }, [materials, purchaseItems]);

  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();

    return materialRollups.filter((row) => {
      if ((row.category === "tool") !== (kind === "tools")) return false;
      if (filters.category !== "all" && row.category !== filters.category) {
        return false;
      }

      if (filters.stock !== "all" && row.stock !== filters.stock) {
        return false;
      }

      if (search.startsWith("#")) return row.id === filters.search.trim().slice(1);
      if (!search) {
        return true;
      }

      return `${row.name} ${row.location} ${row.category}`.toLowerCase().includes(search);
    });
  }, [materialRollups, filters, kind]);

  const summary = useMemo(() => rows.reduce(
    (summary, row) => ({
      lowStockCount: summary.lowStockCount + (row.stock === "low" ? 1 : 0),
      suggestedRestockCount:
        summary.suggestedRestockCount + (row.suggestedOrderQuantity !== null && row.suggestedOrderQuantity > 0 ? 1 : 0),
    }),
    { lowStockCount: 0, suggestedRestockCount: 0 },
  ), [rows]);

  return { ...browse, kind, resetAllFilters, rows, summary };
}
