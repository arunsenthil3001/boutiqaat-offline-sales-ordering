import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { uploadProductCatalog } from "@/lib/products";
import { parseProductCatalogFile } from "@/lib/excel";
import { ValidationError } from "@/lib/errors";

export const POST = withApiUser(async (_userId, req) => {
  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new ValidationError("A CSV/Excel file is required");
  }

  const rows = parseProductCatalogFile(await file.arrayBuffer());
  const products = await uploadProductCatalog(rows);
  return NextResponse.json(products, { status: 201 });
});
