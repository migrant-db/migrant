/** @jsxImportSource @opentui/react */
import { useKeyboard } from "@opentui/react";
import type { QueryRequest } from "../../../domain/index.ts";
import { useStdoutDimensions } from "../../hooks/useStdoutDimensions.ts";
import { theme } from "../../theme.ts";

const MAX_CELL_WIDTH = 30;
const MAX_RECORDS = 20;

function printable(text: string): string {
  return text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return `\\x${Buffer.from(value).toString("hex")}`;
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return printable(text).replace(/\s+/g, " ");
}

const clip = (text: string) => (text.length > MAX_CELL_WIDTH ? `${text.slice(0, MAX_CELL_WIDTH - 1)}…` : text);

export function QueryConfirm({ request, onAnswer }: { request: QueryRequest; onAnswer: (approved: boolean) => void }) {
  useKeyboard((key) => {
    if (key.name === "y") onAnswer(true);
    else if (key.name === "n" || key.name === "escape") onAnswer(false);
  });

  return (
    <box style={{ flexDirection: "column", border: true, borderStyle: "rounded", borderColor: theme.warning, paddingLeft: 1, paddingRight: 1, marginBottom: 1 }}>
      <text style={{ fg: theme.warning }}>
        <strong>{`Run this query on ${request.database}?`}</strong>
      </text>
      <text style={{ fg: theme.textPrimary, marginTop: 1, marginBottom: 1 }} content={printable(request.sql)} />
      {request.superuser && (
        <text style={{ fg: theme.warning }}>
          Connected as a superuser: functions in a query can act outside the database. A read-only role is safer.
        </text>
      )}
      <text style={{ fg: theme.warning }}>
        <strong>⚠ Results are not saved. They are gone once you leave this session.</strong>
      </text>
      <text style={{ fg: theme.textDim }}>Rows are shown to you only. The model gets column names and the row count.</text>
      <text style={{ fg: theme.textSecondary }}>[y] run · [n] or [Esc] cancel</text>
    </box>
  );
}

export interface QueryResultProps {
  database: string;
  columns: string[];
  rows: unknown[][];
  moreRows: boolean;
}

export function QueryResult({ database, columns, rows, moreRows }: QueryResultProps) {
  const { width } = useStdoutDimensions();
  const names = columns.map((c) => clip(printable(c)));
  const cells = rows.map((row) => row.map((value) => clip(formatCell(value))));
  const widths = names.map((name, i) => cells.reduce((max, row) => Math.max(max, row[i]!.length), name.length));
  const tableWidth = widths.reduce((sum, w) => sum + w + 3, 0);

  const line = (row: string[]) => row.map((cell, i) => cell.padEnd(widths[i]!)).join(" │ ");
  const asTable = tableWidth <= width - 10;

  const body = asTable
    ? [line(names), widths.map((w) => "─".repeat(w)).join("─┼─"), ...cells.map(line)].join("\n")
    : rows.slice(0, MAX_RECORDS)
        .map((row, r) => [`── row ${r + 1}`, ...row.map((value, i) => `${names[i]}: ${formatCell(value)}`)].join("\n"))
        .join("\n");

  const shown = asTable ? rows.length : Math.min(rows.length, MAX_RECORDS);
  const total = `${rows.length}${moreRows ? "+" : ""} row${rows.length === 1 && !moreRows ? "" : "s"}`;

  return (
    <box style={{ flexDirection: "column", paddingLeft: 3, paddingRight: 1, marginTop: 1 }}>
      <text style={{ fg: theme.textSecondary }}>{`Result from ${database}`}</text>
      {rows.length > 0 && <text style={{ fg: theme.textPrimary }} content={body} />}
      <text style={{ fg: theme.textDim }}>
        {`${total}${shown < rows.length ? `, showing ${shown}` : ""} · not saved, copy anything you need · not sent to the model`}
      </text>
    </box>
  );
}
