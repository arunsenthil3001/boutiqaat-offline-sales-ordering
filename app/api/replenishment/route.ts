import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { createReplenishmentRequest, listReplenishmentRequests } from "@/lib/replenishment";
import type { ReplenishmentState } from "@prisma/client";

export const GET = withApiUser(async (userId, req) => {
  const { searchParams } = new URL(req.url);
  const storeId = searchParams.get("store") ?? undefined;
  const state = (searchParams.get("state") as ReplenishmentState | null) ?? undefined;
  const requests = await listReplenishmentRequests(userId, { storeId, state: state ?? undefined });
  return NextResponse.json(requests);
});

const createSchema = z.object({ storeId: z.string().min(1) });

export const POST = withApiUser(async (userId, req) => {
  const { storeId } = createSchema.parse(await req.json());
  const request = await createReplenishmentRequest(userId, storeId);
  return NextResponse.json(request, { status: 201 });
});
