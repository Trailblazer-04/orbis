"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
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

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      message: "Your session has expired. Sign in again to continue.",
    };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .order("business_id", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (membershipError || !membership) {
    return {
      success: false,
      message: "We couldn't find your business workspace. Refresh and try again.",
    };
  }

  const { data: context, error: contextError } = await supabase.rpc(
    "get_business_assistant_context",
    { p_business_id: membership.business_id },
  );

  if (contextError || !context) {
    return {
      success: false,
      message: "We couldn't retrieve your business data. Please try again.",
    };
  }

  return getAssistantAnswer({
    context,
    history: parsed.data.history,
    question: parsed.data.question,
  });
}
