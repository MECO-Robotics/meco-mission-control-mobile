import { useState } from "react";

export function useBrowseFilters<T extends object>(defaults: T) {
  const [filters, setFilters] = useState<Readonly<T>>(defaults);
  const updateFilters = (patch: Partial<T>) => setFilters(current => ({ ...current, ...patch }));
  const resetFilters = () => setFilters(defaults);
  return { filters, updateFilters, resetFilters };
}
