import { Button, Tooltip } from "antd";
import { SquareMinus, SquarePlus } from "lucide-react";
import { useListExpansion } from "./useListExpansion";

export function useTreeTableExpansion(branchKeys: readonly string[], defaultExpandedRowKeys: readonly string[] = []) {
  const { expandedKeys, onExpandedKeysChange, allExpanded, toggleAll } = useListExpansion(branchKeys, defaultExpandedRowKeys);
  const label = allExpanded ? "收起所有行" : "展开所有行";
  const Icon = allExpanded ? SquareMinus : SquarePlus;

  return {
    expandable: { expandedRowKeys: expandedKeys, onExpandedRowsChange: onExpandedKeysChange },
    toggle: branchKeys.length > 0 ? <Tooltip title={label} trigger={["hover", "focus"]}>
      <Button type="text" size="small" aria-label={label} aria-expanded={allExpanded} icon={<Icon size={16} />}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") event.stopPropagation();
        }}
        onClick={(event) => {
          event.stopPropagation();
          toggleAll();
        }} />
    </Tooltip> : null,
  };
}
