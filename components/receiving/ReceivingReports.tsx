"use client";

import { useEffect, useState } from "react";

type Tab = "scan-log" | "validation-summary" | "to-report";

const TABS: { key: Tab; label: string }[] = [
  { key: "scan-log", label: "Scan Log" },
  { key: "validation-summary", label: "Validation Summary" },
  { key: "to-report", label: "TO Report" },
];

export default function ReceivingReports({ toId }: { toId: string }) {
  const [tab, setTab] = useState<Tab>("scan-log");
  // null = loading for the current tab; set back to null by selectTab
  // (an event handler, not the effect body) whenever the tab changes.
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);

  function selectTab(next: Tab) {
    setTab(next);
    setRows(null);
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/receiving/tos/${toId}/${tab}`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setRows(Array.isArray(data) ? data : []);
      });
    return () => {
      cancelled = true;
    };
  }, [toId, tab]);

  const loading = rows === null;
  const columns = rows?.[0] ? Object.keys(rows[0]) : [];

  return (
    <div className="mt-6 rounded-lg border border-zinc-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3">
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => selectTab(t.key)}
              className={`rounded px-3 py-1.5 text-sm font-medium ${
                tab === t.key ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <a
          href={`/api/receiving/tos/${toId}/${tab}?format=xlsx`}
          className="rounded border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Export .xlsx
        </a>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-zinc-900">
          <thead className="bg-zinc-50 text-left uppercase text-zinc-500">
            <tr>
              {columns.map((c) => (
                <th key={c} className="whitespace-nowrap px-3 py-2">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row, i) => (
              <tr key={i} className="border-t border-zinc-100">
                {columns.map((c) => (
                  <td key={c} className="whitespace-nowrap px-3 py-1.5">
                    {String(row[c] ?? "")}
                  </td>
                ))}
              </tr>
            ))}
            {!loading && rows?.length === 0 && (
              <tr>
                <td className="px-3 py-6 text-center text-zinc-500">No data yet.</td>
              </tr>
            )}
            {loading && (
              <tr>
                <td className="px-3 py-6 text-center text-zinc-500">Loading...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
