import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listStoreAccessGrants } from "@/lib/store-access-admin";
import { prisma } from "@/lib/prisma";
import StoreAccessManager from "@/components/admin/StoreAccessManager";

export default async function StoreAccessAdminPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.isSuperuser) redirect("/");

  const grants = await listStoreAccessGrants(user.id);
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
  const stores = await prisma.store.findMany({ orderBy: { name: "asc" } });

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-semibold text-zinc-900">Store Access</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Ticket-driven store access grants (Module 3). Revoking sets a grant inactive rather than deleting it, so the
        authorization history stays auditable.
      </p>
      <div className="mt-6">
        <StoreAccessManager
          grants={grants.map((g) => ({ ...g, createdAt: g.createdAt.toISOString() }))}
          users={users}
          stores={stores}
        />
      </div>
    </main>
  );
}
