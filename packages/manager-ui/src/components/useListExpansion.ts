import { useState, type Key } from "react";

export function useListExpansion(keys: readonly string[], defaultExpandedKeys: readonly string[] = []) {
  const [overrides, setOverrides] = useState(() => new Map<string, boolean>());
  const defaults = new Set(defaultExpandedKeys);
  const expandedKeys = keys.filter((key) => overrides.get(key) ?? defaults.has(key));
  const allExpanded = keys.length > 0 && keys.length === expandedKeys.length;

  function onExpandedKeysChange(nextKeys: readonly Key[]) {
    const expanded = new Set(nextKeys);
    setOverrides((current) => {
      const next = new Map(current);
      for (const key of keys) {
        const isExpanded = expanded.has(key);
        if (isExpanded === defaults.has(key)) next.delete(key);
        else next.set(key, isExpanded);
      }
      return next;
    });
  }

  function setKeyExpanded(key: string, expanded: boolean) {
    setOverrides((current) => (current.get(key) ?? defaults.has(key)) === expanded
      ? current : new Map(current).set(key, expanded));
  }

  function toggleAll() {
    setOverrides((current) => {
      const expand = keys.some((key) => !(current.get(key) ?? defaults.has(key)));
      const next = new Map(current);
      for (const key of keys) next.set(key, expand);
      return next;
    });
  }

  return {
    expandedKeys, onExpandedKeysChange, setKeyExpanded, allExpanded, toggleAll,
  };
}
