import type { ReactNode } from "react";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  render: (row: T) => ReactNode;
}

export function DataTable<T>({ columns, rows, getRowKey, emptyLabel = "Nenhum registro encontrado.", responsiveCards = false }: { columns: Array<DataTableColumn<T>>; rows: T[]; getRowKey: (row: T) => string; emptyLabel?: string; responsiveCards?: boolean }): JSX.Element {
  return (
    <div className={responsiveCards ? "ui-table-wrap ui-table-wrap--responsive-cards" : "ui-table-wrap"}>
      <table className="ui-table" role={responsiveCards ? "table" : undefined}>
        <thead role={responsiveCards ? "rowgroup" : undefined}>
          <tr role={responsiveCards ? "row" : undefined}>
            {columns.map((column) => (
              <th key={column.key} scope="col" role={responsiveCards ? "columnheader" : undefined} className={column.align ? `align-${column.align}` : undefined}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role={responsiveCards ? "rowgroup" : undefined}>
          {rows.length === 0 ? (
            <tr role={responsiveCards ? "row" : undefined}>
              <td role={responsiveCards ? "cell" : undefined} colSpan={columns.length}>{emptyLabel}</td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={getRowKey(row)} role={responsiveCards ? "row" : undefined}>
                {columns.map((column) => (
                  <td key={column.key} role={responsiveCards ? "cell" : undefined} data-column={responsiveCards ? column.key : undefined} data-label={responsiveCards ? column.header : undefined} className={column.align ? `align-${column.align}` : undefined}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
