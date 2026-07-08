import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getReplenishmentRequest } from "@/lib/replenishment";
import { prisma } from "@/lib/prisma";
import RequestDetail from "@/components/replenishment/RequestDetail";
import Breadcrumbs from "@/components/Breadcrumbs";

export default async function ReplenishmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  // A store-access denial and a missing record both 404: a user outside a
  // store's access grant should not learn from the response whether the
  // request even exists.
  const request = await getReplenishmentRequest(user.id, id).catch(() => null);
  if (!request) notFound();
  const products = await prisma.product.findMany({ orderBy: { name: "asc" } });

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <Breadcrumbs
        items={[{ label: "Replenishment Requests", href: "/replenishment" }, { label: request.name }]}
      />
      <RequestDetail
        request={{
          ...request,
          requestDate: request.requestDate.toISOString(),
        }}
        products={products}
      />
    </main>
  );
}
