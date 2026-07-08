import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { confirmReplenishmentRequestWithExcel } from "@/lib/replenishment";
import { parseConfirmedUnitsExcel } from "@/lib/excel";
import { ValidationError } from "@/lib/errors";

export const POST = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, req, ctx) => {
  const { id } = await ctx.params;

  const formData = await req.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    throw new ValidationError("A WMS confirmation excel file is required");
  }

  const rows = parseConfirmedUnitsExcel(await file.arrayBuffer());
  const { request, tos } = await confirmReplenishmentRequestWithExcel(userId, id, rows);
  return NextResponse.json({ request, tos });
});
