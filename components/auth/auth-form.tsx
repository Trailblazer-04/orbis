"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { authEmailSchema } from "@/lib/validations/auth";

type AuthFormProps = {
  mode: "login" | "signup";
  initialErrorMessage?: string;
  redirectTo?: string;
};

function getAuthErrorMessage(error: unknown) {
  if (!(error instanceof Error)) {
    return "We couldn't complete your request. Please try again.";
  }

  const isRateLimited =
    /rate.?limit|too many requests/i.test(error.message) ||
    ("status" in error && error.status === 429) ||
    ("code" in error &&
      (error.code === "over_request_rate_limit" ||
        error.code === "over_email_send_rate_limit"));

  if (isRateLimited) {
    return "Supabase has temporarily rate-limited authentication requests. Please wait before trying again; repeated submissions won't bypass the limit.";
  }

  return error.message;
}

export function AuthForm({
  mode,
  initialErrorMessage = "",
  redirectTo = "/dashboard",
}: AuthFormProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const submissionInProgress = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(initialErrorMessage);
  const [successMessage, setSuccessMessage] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) {
      return;
    }

    submissionInProgress.current = true;
    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    try {
      const formData = new FormData(event.currentTarget);
      const emailResult = authEmailSchema.safeParse(formData.get("email"));
      const password = String(formData.get("password") ?? "");
      const fullName = String(formData.get("fullName") ?? "").trim();

      if (!emailResult.success) {
        setErrorMessage("Enter a valid email address.");
        return;
      }

      const email = emailResult.data;

      if (isSignup && fullName.length < 2) {
        setErrorMessage("Enter your name using at least 2 characters.");
        return;
      }

      if (isSignup && password.length < 8) {
        setErrorMessage("Your password must be at least 8 characters.");
        return;
      }

      const supabase = createClient();

      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`,
          },
        });

        if (error) {
          throw error;
        }

        if (data.session) {
          router.replace(redirectTo);
          router.refresh();
          return;
        }

        setSuccessMessage(
          "Account created. Check your email to confirm your address, then sign in.",
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) {
          throw error;
        }

        router.replace(redirectTo);
        router.refresh();
      }
    } catch (error) {
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <aside className="auth-aside">
        <Link className="brand" href="/login" aria-label="Orbis home">
          <span className="brand-mark" aria-hidden="true">
            ◉
          </span>
          Orbis
        </Link>

        <div className="aside-copy">
          <p className="aside-eyebrow">A clearer view of your business</p>
          <h1>Make room for what&apos;s next.</h1>
          <p>
            Bring the moving parts of your business together, so you can focus
            on the work that matters.
          </p>
        </div>

        <p className="aside-footnote">One calm place to run your business.</p>
      </aside>

      <section className="auth-main">
        <div className="auth-card">
          <Link className="brand auth-mobile-brand" href="/login">
            <span className="brand-mark" aria-hidden="true">
              ◉
            </span>
            Orbis
          </Link>

          <div className="auth-heading">
            <h2>{isSignup ? "Create your account" : "Welcome back"}</h2>
            <p>
              {isSignup
                ? "Start bringing your business into focus."
                : "Sign in to continue to your workspace."}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignup && (
              <div className="form-field">
                <label htmlFor="fullName">Full name</label>
                <input
                  autoComplete="name"
                  id="fullName"
                  maxLength={100}
                  minLength={2}
                  name="fullName"
                  placeholder="Your name"
                  required
                />
              </div>
            )}

            <div className="form-field">
              <label htmlFor="email">Email address</label>
              <input
                autoComplete="email"
                id="email"
                name="email"
                placeholder="you@company.com"
                required
                type="email"
              />
            </div>

            <div className="form-field">
              <label htmlFor="password">Password</label>
              <input
                autoComplete={isSignup ? "new-password" : "current-password"}
                id="password"
                minLength={isSignup ? 8 : undefined}
                name="password"
                placeholder="At least 8 characters"
                required
                type="password"
              />
            </div>

            {errorMessage && (
              <p className="auth-message" role="alert">
                {errorMessage}
              </p>
            )}
            {successMessage && (
              <p className="auth-message success" role="status">
                {successMessage}
              </p>
            )}

            <button className="auth-submit" disabled={isSubmitting} type="submit">
              {isSubmitting
                ? "Please wait..."
                : isSignup
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <p className="auth-switch">
            {isSignup ? "Already have an account? " : "New to Orbis? "}
            <Link href={isSignup ? "/login" : "/signup"}>
              {isSignup ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </div>
      </section>
    </main>
  );
}
