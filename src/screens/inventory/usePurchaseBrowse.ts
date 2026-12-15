import { useMemo, useState } from "react";
import type { PurchaseItem, Task, Vendor } from "../../types/domain";

type Filters = { search: string; orderStatus: string; vendorId: string; approval: string };
type Inputs = { items: PurchaseItem[]; tasksById: Record<string, Task>; vendorsById: Record<string, Vendor> };

export function usePurchaseBrowse({ items, tasksById, vendorsById }: Inputs) {
  const [filters, setFilters] = useState<Readonly<Filters>>({ search: "", orderStatus: "all", vendorId: "all", approval: "all" });
  const updateFilters = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));
  const vendorOptions = useMemo(() => {
    const ids = new Set(items.flatMap((item) => item.quotes.map((quote) => quote.vendorId)));
    return [...ids].map((id) => ({ id, name: vendorsById[id]?.name ?? "Unknown vendor" })).sort((a, b) => a.name.localeCompare(b.name));
  }, [items, vendorsById]);
  const rows = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return items.filter((item) => {
      const vendorIds = item.quotes.map((quote) => quote.vendorId);
      if ((filters.orderStatus !== "all" && item.orderStatus !== filters.orderStatus) ||
          (filters.vendorId !== "all" && !vendorIds.includes(filters.vendorId)) ||
          (filters.approval !== "all" && item.approvalStatus !== filters.approval)) return false;
      if (!search) return true;
      const task = item.taskId ? tasksById[item.taskId] : undefined;
      const vendors = vendorIds.map((id) => vendorsById[id]?.name ?? "").join(" ");
      return `${item.title} ${task?.title ?? ""} ${vendors} ${item.purchaseOrderNumber ?? ""}`.toLowerCase().includes(search);
    }).sort((a, b) => a.title.localeCompare(b.title));
  }, [items, filters, tasksById, vendorsById]);
  return { filters, updateFilters, rows, vendorOptions };
}
