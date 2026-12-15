import { useBrowseFilters } from "../../ui/useBrowseFilters";
import { useCallback, useMemo } from "react";
import type { PurchaseItem, Task, Vendor } from "../../types/domain";

type Filters = { search: string; orderStatus: string; vendorId: string; approval: string };
type Inputs = { items: PurchaseItem[]; tasksById: Record<string, Task>; vendorsById: Record<string, Vendor> };

export function usePurchaseBrowse({ items, tasksById, vendorsById }: Inputs) {
  const browse = useBrowseFilters<Filters>({ search: "", orderStatus: "all", vendorId: "all", approval: "all" });
  const { filters } = browse;
  const vendorName = useCallback((id: string) => vendorsById[id]?.name ?? "Unknown vendor", [vendorsById]);
  const vendorOptions = useMemo(() => {
    const ids = new Set(items.flatMap((item) => item.quotes.map((quote) => quote.vendorId)));
    return [...ids].map((id) => ({ id, name: vendorName(id) })).sort((a, b) => a.name.localeCompare(b.name));
  }, [items, vendorName]);
  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return items.filter((item) => {
      const vendorIds = item.quotes.map((quote) => quote.vendorId);
      if ((filters.orderStatus !== "all" && item.orderStatus !== filters.orderStatus) ||
          (filters.vendorId !== "all" && !vendorIds.includes(filters.vendorId)) ||
          (filters.approval !== "all" && item.approvalStatus !== filters.approval)) return false;
      if (!search) return true;
      const task = item.taskId ? tasksById[item.taskId] : undefined;
      return [item.title, task?.title, ...vendorIds.map(vendorName), item.purchaseOrderNumber, item.trackingNumber]
        .join(" ").toLowerCase().includes(search);
    }).sort((a, b) => a.title.localeCompare(b.title));
  }, [items, filters, tasksById, vendorName]);
  return { ...browse, rows, vendorOptions, vendorName };
}
