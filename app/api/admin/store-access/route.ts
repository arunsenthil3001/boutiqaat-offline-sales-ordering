import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { grantStoreAccess, listStoreAccessGrants } from "@/lib/store-access-admin";

export const GET = withApiUser(async (userId) => {
  const grants = await listStoreAccessGrants(userId);
  return NextResponse.json(grants);
});

const bodySchema = z.object({
  userId: z.string().min(1),
  storeId: z.string().min(1),
  ticketReference: z.string().min(1),
});

export const POST = withApiUser(async (userId, req) => {
  const input = bodySchema.parse(await req.json());
  const grant = await grantStoreAccess(userId, input);
  return NextResponse.json(grant, { status: 201 });
});
