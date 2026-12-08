"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authRedirect } from "@/lib/cn";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { MonoLabel } from "@/components/ui/mono-label";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setErrorMessage("");
    setMessage("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: authRedirect("/auth/callback?next=/account/password"),
      });
      if (error) throw error;
      setMessage("Check your email. Open the link on this phone or computer. It leads back to this website, where you can choose a new password.");
    } catch (error) {
      const text = error instanceof Error ? error.message : "Could not send the reset email.";
      setErrorMessage(text.toLowerCase().includes("rate limit") ? "Reset emails are paused for a while. Try again later." : text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
      <MonoLabel>Account</MonoLabel>
      <h1 className="mt-3 font-display text-5xl font-black tracking-[-0.04em]">Reset password.</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        Use the email on your account. The link opens this website so you can set a new password.
      </p>
      <form className="mt-7 space-y-4" onSubmit={submit}>
        <label className="block">
          <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">Email</span>
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="h-12 w-full rounded-2xl border border-line bg-bg px-4 outline-none focus:border-ember"
          />
        </label>
        {errorMessage && <p role="alert" className="text-sm text-error">{errorMessage}</p>}
        {message && <p role="status" className="text-sm text-sage">{message}</p>}
        <button
          type="submit"
          disabled={busy}
          className="h-12 w-full rounded-full bg-ember px-5 font-semibold text-near-black disabled:opacity-60"
        >
          {busy ? "Please wait…" : "Email me a reset link"}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-ink-muted">
        <Link href="/login" className="font-semibold text-ember">Back to sign in</Link>
      </p>
    </section>
  );
}
