import { NextResponse } from "next/server";
import { withApiUser } from "@/lib/api-helpers";
import { getValidationSummary } from "@/lib/receiving-reports";
import { buildXlsxBuffer } from "@/lib/excel";

export const GET = withApiUser<{ params: Promise<{ id: string }> }>(async (userId, req, ctx) => {
  const { id } = await ctx.params;
  const rows = await getValidationSummary(userId, id);

  if (new URL(req.url).searchParams.get("format") === "xlsx") {
    const buffer = buildXlsxBuffer(rows, "Validation Summary");
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="validation-summary-${id}.xlsx"`,
      },
    });
  }

  return NextResponse.json(rows);
});
