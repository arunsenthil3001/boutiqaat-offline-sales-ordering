import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listProducts } from "@/lib/products";
import ProductCatalogManager from "@/components/products/ProductCatalogManager";

export default async function ProductsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const products = await listProducts();

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <h1 className="text-2xl font-semibold text-zinc-900">Products</h1>
      <p className="mt-1 text-sm text-zinc-600">
        The SKU catalog that populates the product dropdown in Replenishment. Upload a list to add or update SKUs --
        uploading never removes a SKU already in use.
      </p>
      <div className="mt-6">
        <ProductCatalogManager products={products} />
      </div>
    </main>
  );
}
