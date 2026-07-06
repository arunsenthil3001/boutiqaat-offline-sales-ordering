import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { listReceivingTOs } from "@/lib/receiving";
import type { ReceivingToState } from "@prisma/client";

const DEFAULT_STATES: ReceivingToState[] = ["shipped", "partially_received"];

export const GET = withApiUser(async (userId, req) => {
  const { searchParams } = new URL(req.url);
  const storeId = searchParams.get("store") ?? undefined;
  const stateParam = searchParams.get("state");
  const states = stateParam
    ? (stateParam.split(",") as ReceivingToState[])
    : DEFAULT_STATES;

  const tos = await listReceivingTOs(userId, { storeId, states });
  return NextResponse.json(tos);
});
