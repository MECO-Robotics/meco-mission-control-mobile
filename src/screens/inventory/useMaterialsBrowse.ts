import { useMemo, useState } from "react";
import type { Material, PurchaseItem } from "../../types/domain";
import type { MaterialRollup } from "../../ui/types";

import { normalizeQuantity, purchaseQuantities } from "./purchaseQuantities";

type Filters = { search: string; category: string; stock: string };
type InventoryKind = "materials" | "tools";
type Inputs = { materials: Material[]; purchaseItems: PurchaseItem[]; kind?: InventoryKind };
const defaultFilters: Filters = { search: "", category: "all", stock: "all" };

export function useMaterialsBrowse({ materials, purchaseItems, kind = "materials" }: Inputs) {
  const [filtersByKind, setFilters] = useState({ materials: defaultFilters, tools: defaultFilters });
  const filters = filtersByKind[kind];
  const updateFilters = (patch: Partial<Filters>) => setFilters((current) => ({
    ...current, [kind]: { ...current[kind], ...patch },
  }));
  const materialRollups = useMemo(() => {
    const rows: MaterialRollup[] = [];

    for (const material of materials) {
      const relatedPurchases = purchaseItems.filter((item) => item.materialId === material.id);
      const openPurchases = relatedPurchases.filter((item) => item.approvalStatus !== "rejected" && !["delivered", "cancelled"].includes(item.orderStatus));
      const openPurchaseQuantity = normalizeQuantity(openPurchases.reduce((sum, item) => sum + (purchaseQuantities(item).remaining ?? 0), 0));
      rows.push({
        id: material.id,
        name: material.name,
        category: material.category,
        onHand: material.onHandQuantity,
        reorderPoint: material.reorderPoint,
        openDemand: 0,
        openPurchaseCount: openPurchases.length,
        openPurchaseQuantity,
        suggestedOrderQuantity: material.onHandQuantity === null || material.reorderPoint === null
          ? null
          : Math.max(0, normalizeQuantity(material.reorderPoint - normalizeQuantity(material.onHandQuantity + openPurchaseQuantity))),
        vendor: "See purchasing records",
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

      if (!search) {
        return true;
      }

      return `${row.name} ${row.vendor} ${row.category}`.toLowerCase().includes(search);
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

  return { kind, filters, updateFilters, rows, summary };
}
