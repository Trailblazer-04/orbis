import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  generatedReportSchema,
  prioritizeInsightReport,
} from "@/lib/insights/report";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const pageSize = 1000;

function hasValidCronAuthorization(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  const suppliedSecret = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : "";

  if (!expectedSecret || !suppliedSecret) return false;

  const expected = Buffer.from(expectedSecret);
  const supplied = Buffer.from(suppliedSecret);
  return (
    expected.length === supplied.length && timingSafeEqual(expected, supplied)
  );
}

export async function POST(request: Request) {
  if (!process.env.CRON_SECRET?.trim()) {
    return NextResponse.json(
      { error: "The scheduled analysis is not configured." },
      { status: 503 },
    );
  }
  if (!hasValidCronAuthorization(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let supabase: ReturnType<typeof createAdminClient>;
  try {
    supabase = createAdminClient();
  } catch (error) {
    console.error("[Orbis Insights Cron] Admin client is not configured.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "The scheduled analysis is not configured." },
      { status: 503 },
    );
  }

  const scheduledFor = new Date().toISOString().slice(0, 10);
  let generated = 0;
  let skipped = 0;
  let failed = 0;
  let offset = 0;

  while (true) {
    const { data: businesses, error: businessesError } = await supabase
      .from("businesses")
      .select("id")
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (businessesError) {
      console.error("[Orbis Insights Cron] Business lookup failed.", {
        code: businessesError.code,
      });
      return NextResponse.json(
        { error: "Business analysis could not be started." },
        { status: 500 },
      );
    }

    for (const business of businesses) {
      try {
        const { data: existingReport, error: existingReportError } =
          await supabase
            .from("business_insight_reports")
            .select("id")
            .eq("business_id", business.id)
            .eq("scheduled_for", scheduledFor)
            .maybeSingle();

        if (existingReportError) {
          console.error("[Orbis Insights Cron] Daily report lookup failed.", {
            businessId: business.id,
            code: existingReportError.code,
          });
          failed += 1;
          continue;
        }
        if (existingReport) {
          skipped += 1;
          continue;
        }

        const { data, error } = await supabase.rpc(
          "generate_business_insight_report",
          {
            p_business_id: business.id,
            p_scheduled_for: scheduledFor,
          },
        );

        if (error?.code === "23505") {
          skipped += 1;
          continue;
        }
        if (error) {
          console.error("[Orbis Insights Cron] Report generation failed.", {
            businessId: business.id,
            code: error.code,
          });
          failed += 1;
          continue;
        }

        const parsedReport = generatedReportSchema.safeParse(data);
        if (!parsedReport.success) {
          console.error("[Orbis Insights Cron] Generated report was invalid.", {
            businessId: business.id,
          });
          failed += 1;
          continue;
        }

        await prioritizeInsightReport(
          supabase,
          business.id,
          parsedReport.data,
        );
        generated += 1;
      } catch (error) {
        console.error("[Orbis Insights Cron] Business analysis failed.", {
          businessId: business.id,
          name: error instanceof Error ? error.name : "UnknownError",
        });
        failed += 1;
      }
    }

    if (businesses.length < pageSize) break;
    offset += pageSize;
  }

  return NextResponse.json({
    scheduledFor,
    generated,
    skipped,
    failed,
  });
}
