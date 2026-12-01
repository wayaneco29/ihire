import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";

export type TableEmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
};

export function TableEmptyState({
  title,
  description,
  action,
}: TableEmptyStateProps) {
  return (
    <div role="status">
      <EmptyState compact title={title} description={description} action={action} />
    </div>
  );
}

export function TableEmptyRow({
  colSpan,
  ...emptyState
}: TableEmptyStateProps & { colSpan: number }) {
  return (
    <tr>
      <td className="p-0" colSpan={colSpan}>
        <TableEmptyState {...emptyState} />
      </td>
    </tr>
  );
}
