import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getAllowedStoreIds } from "@/lib/store-access";
import { prisma } from "@/lib/prisma";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const allowedStoreIds = await getAllowedStoreIds(user.id);
  const stores = await prisma.store.findMany({ where: { id: { in: allowedStoreIds } } });

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-semibold text-zinc-900">Welcome, {user.name}</h1>
      <p className="mt-1 text-sm text-zinc-600">
        You have access to {stores.length} store{stores.length === 1 ? "" : "s"}:{" "}
        {stores.length > 0 ? stores.map((s) => s.name).join(", ") : "none (contact an admin for a ticket-authorized grant)"}
      </p>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/replenishment"
          className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm hover:border-zinc-400"
        >
          <h2 className="text-lg font-medium text-zinc-900">Replenishment Requests</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Create and confirm store replenishment requests (PO).
          </p>
        </Link>
        <Link
          href="/receiving"
          className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm hover:border-zinc-400"
        >
          <h2 className="text-lg font-medium text-zinc-900">Receiving (GRN)</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Scan shipments into boxes and reconcile discrepancies.
          </p>
        </Link>
      </div>
    </main>
  );
}
