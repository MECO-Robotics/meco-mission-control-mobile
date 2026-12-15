import { useState } from "react";

export function useBrowseFilters<T extends Record<string, string>>(defaults: T) {
  const [filters, setFilters] = useState<Readonly<T>>(defaults);
  const updateFilters = (patch: Partial<T>) => setFilters(current => ({ ...current, ...patch }));
  const resetFilters = () => setFilters(defaults);
  const hasActiveFilters = Object.keys(defaults).some(key => filters[key] !== defaults[key]);
  return { filters, updateFilters, resetFilters, hasActiveFilters };
}
