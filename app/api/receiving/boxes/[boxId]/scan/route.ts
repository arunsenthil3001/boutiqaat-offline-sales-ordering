import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiUser } from "@/lib/api-helpers";
import { scanItem } from "@/lib/receiving";

const bodySchema = z.object({
  barcode: z.string().min(1),
  lotSerial: z.string().optional(),
});

export const POST = withApiUser<{ params: Promise<{ boxId: string }> }>(async (userId, req, ctx) => {
  const { boxId } = await ctx.params;
  const { barcode, lotSerial } = bodySchema.parse(await req.json());
  const line = await scanItem(userId, boxId, barcode, lotSerial);
  return NextResponse.json(line);
});
