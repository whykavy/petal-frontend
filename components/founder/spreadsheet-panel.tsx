"use client";

import type { CSSProperties } from "react";
import DataGrid from "react-data-grid";

export function FounderSpreadsheetPanel({
  gridColumns,
  gridRows,
  rowCount,
  columnCount,
  sheetName,
}: {
  gridColumns: any[];
  gridRows: Record<string, string | number>[];
  rowCount: number;
  columnCount: number;
  sheetName: string;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#fcfdff]">
      <div className="bg-[#f8fbfd] px-4 pt-4">
        <div className="inline-flex items-center bg-white px-4 py-2 text-[13px] text-[#536171]">
          {sheetName}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="px-4 py-2 text-[12px] text-[#a2afba]">
          {rowCount > 0 ? `${rowCount} rows • ${columnCount} columns` : "Spreadsheet ready"}
        </div>
        <div className="min-h-0 flex-1 px-4 pb-4">
          <DataGrid
            className="rdg-light h-full border-0 text-[12px]"
            columns={gridColumns}
            defaultColumnOptions={{
              resizable: true,
              sortable: false,
            }}
            enableVirtualization
            headerRowHeight={34}
            rowHeight={32}
            rows={gridRows}
            style={{
              blockSize: "100%",
              border: "none",
              "--rdg-background-color": "#ffffff",
              "--rdg-header-background-color": "#f7fafc",
              "--rdg-border-color": "#eef3f7",
              "--rdg-row-hover-background-color": "#fafcff",
            } as CSSProperties}
          />
        </div>
      </div>
    </div>
  );
}
