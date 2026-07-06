import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withApiUser } from "@/lib/api-helpers";

export const GET = withApiUser(async () => {
  const products = await prisma.product.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json(products);
});
