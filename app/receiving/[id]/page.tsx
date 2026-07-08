import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { computeToSummary, getReceivingTO } from "@/lib/receiving";
import Breadcrumbs from "@/components/Breadcrumbs";
import ReceivingReports from "@/components/receiving/ReceivingReports";

const BOX_STATE_COLORS: Record<string, string> = {
  not_started: "bg-zinc-100 text-zinc-700",
  in_progress: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  completed_discrepancy: "bg-amber-100 text-amber-700",
};

const TO_STATE_COLORS: Record<string, string> = {
  shipped: "bg-zinc-100 text-zinc-700",
  partially_received: "bg-blue-100 text-blue-700",
  completed: "bg-green-100 text-green-700",
  completed_with_discrepancy: "bg-amber-100 text-amber-700",
};

export default async function ReceivingToPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const to = await getReceivingTO(user.id, id).catch(() => null);
  if (!to) notFound();
  const summary = computeToSummary(to);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <Breadcrumbs items={[{ label: "Receiving", href: "/receiving" }, { label: to.name }]} />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 bg-white p-4">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">{to.name}</h1>
          <p className="text-sm text-zinc-600">{to.store.name}</p>
        </div>
        <span className={`rounded px-2 py-1 text-xs font-medium ${TO_STATE_COLORS[to.state]}`}>
          {to.state.replace(/_/g, " ")}
        </span>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-4">
        <SummaryCard label="Boxes" value={summary.boxCount} />
        <SummaryCard label="Total Expected Qty" value={summary.totalExpectedQty} />
        <SummaryCard label="Total Scanned Qty" value={summary.totalScannedQty} />
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm text-zinc-900">
          <thead className="bg-zinc-50 text-left text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-4 py-2">Box</th>
              <th className="px-4 py-2">Lines</th>
              <th className="px-4 py-2">State</th>
            </tr>
          </thead>
          <tbody>
            {to.boxes.map((box) => (
              <tr key={box.id} className="border-t border-zinc-100 hover:bg-zinc-50">
                <td className="px-4 py-2">
                  <Link href={`/receiving/${to.id}/box/${box.id}`} className="font-medium text-zinc-900 hover:underline">
                    {box.boxCode}
                  </Link>
                </td>
                <td className="px-4 py-2">{box.lines.length}</td>
                <td className="px-4 py-2">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${BOX_STATE_COLORS[box.state]}`}>
                    {box.state.replace(/_/g, " ")}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ReceivingReports toId={to.id} />
    </main>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4">
      <p className="text-xs font-medium uppercase text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-zinc-900">{value}</p>
    </div>
  );
}
