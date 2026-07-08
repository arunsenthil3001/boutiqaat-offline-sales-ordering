"use client";

import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";

type DiscrepancyReason = "damaged" | "expired" | "miscount" | "missing" | "mis_shipped";
const REASONS: DiscrepancyReason[] = ["damaged", "expired", "miscount", "missing", "mis_shipped"];

type Line = {
  id: string;
  lotSerial: string | null;
  expectedQty: number;
  scannedQty: number;
  discrepancyReason: DiscrepancyReason | null;
  product: { id: string; sku: string; name: string; tracking: "none" | "lot" | "serial" };
};

type Box = {
  id: string;
  boxCode: string;
  state: "not_started" | "in_progress" | "completed" | "completed_discrepancy";
  lines: Line[];
};

const BOX_STATE_COLORS: Record<string, string> = {
  not_started: "bg-zinc-100 text-zinc-700",
  in_progress: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  completed_discrepancy: "bg-amber-100 text-amber-700",
};

export default function BoxScanner({ box }: { box: Box }) {
  const router = useRouter();
  const [barcode, setBarcode] = useState("");
  const [lotSerial, setLotSerial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adjusting, setAdjusting] = useState<string | null>(null); // lineId being adjusted
  const [adjustQty, setAdjustQty] = useState(0);
  const [adjustReason, setAdjustReason] = useState<DiscrepancyReason>("miscount");
  const [corrections, setCorrections] = useState<Record<string, unknown[]>>({});

  const isOpen = box.state === "not_started" || box.state === "in_progress";
  const isCompleted = box.state === "completed" || box.state === "completed_discrepancy";

  async function scan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/receiving/boxes/${box.id}/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode, lotSerial: lotSerial || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Scan failed");
        return;
      }
      setBarcode("");
      setLotSerial("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function setReason(lineId: string, reason: DiscrepancyReason | "") {
    setError(null);
    const res = await fetch(`/api/receiving/box-lines/${lineId}/reason`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: reason || null }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body.error ?? "Could not set discrepancy reason");
      return;
    }
    router.refresh();
  }

  async function finishBox() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/receiving/boxes/${box.id}/finish`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not finish box");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function recount() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/receiving/boxes/${box.id}/recount`, { method: "POST" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not reopen box");
        return;
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function saveAdjustment(lineId: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/receiving/box-lines/${lineId}/adjust`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newScannedQty: adjustQty, reason: adjustReason }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ?? "Could not save correction");
        return;
      }
      setAdjusting(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function loadCorrections(lineId: string) {
    const res = await fetch(`/api/receiving/box-lines/${lineId}/corrections`);
    const data = await res.json().catch(() => []);
    setCorrections((prev) => ({ ...prev, [lineId]: data }));
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 bg-white p-4">
        <h1 className="text-xl font-semibold text-zinc-900">{box.boxCode}</h1>
        <div className="flex items-center gap-3">
          <span className={`rounded px-2 py-1 text-xs font-medium ${BOX_STATE_COLORS[box.state]}`}>
            {box.state.replace(/_/g, " ")}
          </span>
          {isCompleted && (
            <button
              onClick={recount}
              disabled={busy}
              className="rounded bg-amber-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              Recount
            </button>
          )}
          {isOpen && (
            <button
              onClick={finishBox}
              disabled={busy}
              className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              Finish Box
            </button>
          )}
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

      {isOpen && (
        <form onSubmit={scan} className="mt-6 flex flex-wrap items-end gap-3 rounded-lg border border-zinc-200 bg-white p-4">
          <div>
            <label className="block text-xs font-medium text-zinc-500">Barcode / SKU</label>
            <input
              autoFocus
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="mt-1 w-48 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
              placeholder="Scan or type SKU"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-500">Lot / Serial (if required)</label>
            <input
              value={lotSerial}
              onChange={(e) => setLotSerial(e.target.value)}
              className="mt-1 w-48 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !barcode}
            className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            Scan
          </button>
        </form>
      )}

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm text-zinc-900">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-2">Product</th>
              <th className="px-4 py-2">Lot/Serial</th>
              <th className="px-4 py-2 text-right">Expected</th>
              <th className="px-4 py-2 text-right">Scanned</th>
              <th className="px-4 py-2">Discrepancy Reason</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody>
            {box.lines.map((line) => {
              const discrepant = line.scannedQty !== line.expectedQty;
              return (
                <Fragment key={line.id}>
                  <tr className="border-t border-zinc-100">
                    <td className="px-4 py-2">
                      {line.product.name} <span className="text-zinc-400">({line.product.sku})</span>
                      {line.product.tracking !== "none" && (
                        <span className="ml-1 text-xs text-zinc-400">[{line.product.tracking}]</span>
                      )}
                    </td>
                    <td className="px-4 py-2">{line.lotSerial ?? "-"}</td>
                    <td className="px-4 py-2 text-right">{line.expectedQty}</td>
                    <td className="px-4 py-2 text-right">
                      <span className={discrepant ? "font-medium text-amber-600" : ""}>{line.scannedQty}</span>
                    </td>
                    <td className="px-4 py-2">
                      <select
                        value={line.discrepancyReason ?? ""}
                        onChange={(e) => setReason(line.id, e.target.value as DiscrepancyReason | "")}
                        disabled={isCompleted}
                        className="rounded border border-zinc-300 px-2 py-1 text-xs disabled:bg-zinc-50"
                      >
                        <option value="">{discrepant ? "Select reason..." : "(matches expected)"}</option>
                        {REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {box.state === "in_progress" && adjusting !== line.id && (
                          <button
                            onClick={() => {
                              setAdjusting(line.id);
                              setAdjustQty(line.scannedQty);
                              setAdjustReason(line.discrepancyReason ?? "miscount");
                            }}
                            className="text-xs text-zinc-600 hover:underline"
                          >
                            Adjust qty
                          </button>
                        )}
                        <button onClick={() => loadCorrections(line.id)} className="text-xs text-zinc-600 hover:underline">
                          History
                        </button>
                      </div>
                    </td>
                  </tr>
                  {adjusting === line.id && (
                    <tr className="border-t border-zinc-100 bg-zinc-50">
                      <td colSpan={6} className="px-4 py-3">
                        <div className="flex flex-wrap items-end gap-3">
                          <div>
                            <label className="block text-xs font-medium text-zinc-500">New scanned qty</label>
                            <input
                              type="number"
                              min={0}
                              value={adjustQty}
                              onChange={(e) => setAdjustQty(Number(e.target.value))}
                              className="mt-1 w-24 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-zinc-500">Reason</label>
                            <select
                              value={adjustReason}
                              onChange={(e) => setAdjustReason(e.target.value as DiscrepancyReason)}
                              className="mt-1 rounded border border-zinc-300 px-2 py-1 text-sm text-zinc-900"
                            >
                              {REASONS.map((r) => (
                                <option key={r} value={r}>
                                  {r.replace(/_/g, " ")}
                                </option>
                              ))}
                            </select>
                          </div>
                          <button
                            onClick={() => saveAdjustment(line.id)}
                            disabled={busy}
                            className="rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                          >
                            Save correction
                          </button>
                          <button onClick={() => setAdjusting(null)} className="text-sm text-zinc-500 hover:underline">
                            Cancel
                          </button>
                        </div>
                        <p className="mt-2 text-xs text-zinc-500">
                          Every change here is appended to the correction log (previous → new value); the original
                          scanned quantity is never silently overwritten.
                        </p>
                      </td>
                    </tr>
                  )}
                  {corrections[line.id] && corrections[line.id].length > 0 && (
                    <tr className="border-t border-zinc-100 bg-zinc-50">
                      <td colSpan={6} className="px-4 py-3">
                        <p className="text-xs font-medium uppercase text-zinc-500">Correction history</p>
                        <ul className="mt-1 space-y-1 text-xs text-zinc-600">
                          {(
                            corrections[line.id] as Array<{
                              id: string;
                              previousScannedQty: number;
                              newScannedQty: number;
                              reason: string;
                              correctedAt: string;
                              correctedBy: { name: string };
                            }>
                          ).map((c) => (
                            <li key={c.id}>
                              {new Date(c.correctedAt).toLocaleString()} — {c.previousScannedQty} → {c.newScannedQty} (
                              {c.reason.replace(/_/g, " ")}) by {c.correctedBy.name}
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                  {corrections[line.id] && corrections[line.id].length === 0 && (
                    <tr className="border-t border-zinc-100 bg-zinc-50">
                      <td colSpan={6} className="px-4 py-2 text-xs text-zinc-500">
                        No corrections recorded for this line.
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
