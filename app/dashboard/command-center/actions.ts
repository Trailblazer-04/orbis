"use server";

import { z } from "zod";
import { getActiveBusinessContext } from "@/lib/business-workspace";
import { getAssistantAnswer } from "@/lib/assistant/provider";

const assistantRequestSchema = z.object({
  question: z.string().trim().min(2).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1200),
      }),
    )
    .max(10),
});

export type AssistantActionResult =
  | { success: true; answer: string; provider: "gemini" | "groq" }
  | { success: false; message: string };

export async function askBusinessAssistant(
  input: unknown,
): Promise<AssistantActionResult> {
  const parsed = assistantRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Your message could not be read. Please shorten it and try again.",
    };
  }

  const context = await getActiveBusinessContext();
  if (context.status === "unauthenticated") {
    return {
      success: false,
      message: "Your session has expired. Sign in again to continue.",
    };
  }
  if (context.status !== "ready") {
    return {
      success: false,
      message: "We couldn't find your business workspace. Refresh and try again.",
    };
  }

  const { data: assistantContext, error: contextError } = await context.supabase.rpc(
    "get_business_assistant_context",
    { p_business_id: context.businessId },
  );

  if (contextError || !assistantContext) {
    return {
      success: false,
      message: "We couldn't retrieve your business data. Please try again.",
    };
  }

  return getAssistantAnswer({
    context: assistantContext,
    history: parsed.data.history,
    question: parsed.data.question,
  });
}
