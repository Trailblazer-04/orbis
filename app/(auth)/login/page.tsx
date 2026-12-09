import { AuthForm } from "@/components/auth/auth-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//")
      ? next
      : "/dashboard";

  return (
    <AuthForm
      initialErrorMessage={
        error === "confirmation-failed"
          ? "That confirmation link is invalid or has expired. Please sign in again or request a new link."
          : ""
      }
      mode="login"
      redirectTo={safeNext}
    />
  );
}
