import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { removeRequestLine } from "@/lib/replenishment";

export const DELETE = withApiUser<{ params: Promise<{ id: string; lineId: string }> }>(
  async (userId, _req, ctx) => {
    const { id, lineId } = await ctx.params;
    await removeRequestLine(userId, id, lineId);
    return NextResponse.json({ ok: true });
  }
);
