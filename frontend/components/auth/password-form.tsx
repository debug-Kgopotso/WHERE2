"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { MonoLabel } from "@/components/ui/mono-label";

export function PasswordForm() {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setSignedIn(Boolean(data.user));
      setReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setSignedIn(Boolean(session?.user) || event === "PASSWORD_RECOVERY");
      setReady(true);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setMessage("");
    if (password !== confirm) {
      setErrorMessage("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      setMessage("Your password is updated. You can continue into WHERE2.");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not update the password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="w-full max-w-md rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
      <MonoLabel>Account</MonoLabel>
      <h1 className="mt-3 font-display text-5xl font-black tracking-[-0.04em]">New password.</h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        {signedIn
          ? "Choose a new password for this account. Use at least 8 characters."
          : "Open the reset link from your email on this website, then choose a new password."}
      </p>
      {ready && signedIn && (
        <form className="mt-7 space-y-4" onSubmit={submit}>
          <label className="block">
            <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">New password</span>
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-12 w-full rounded-2xl border border-line bg-bg px-4 outline-none focus:border-ember"
            />
          </label>
          <label className="block">
            <span className="mb-2 block font-mono text-[11px] uppercase tracking-[0.08em]">Confirm password</span>
            <input
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              minLength={8}
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="h-12 w-full rounded-2xl border border-line bg-bg px-4 outline-none focus:border-ember"
            />
          </label>
          <button
            type="button"
            onClick={() => setShowPassword((current) => !current)}
            className="text-sm font-semibold text-ink-muted"
          >
            {showPassword ? "Hide passwords" : "Show passwords"}
          </button>
          {errorMessage && <p role="alert" className="text-sm text-error">{errorMessage}</p>}
          {message && <p role="status" className="text-sm text-sage">{message}</p>}
          <button
            type="submit"
            disabled={busy}
            className="h-12 w-full rounded-full bg-ember px-5 font-semibold text-near-black disabled:opacity-60"
          >
            {busy ? "Please wait…" : "Save password"}
          </button>
        </form>
      )}
      {ready && !signedIn && (
        <p className="mt-7 text-sm text-ink-muted">
          <Link href="/forgot-password" className="font-semibold text-ember">Email me a reset link</Link>
        </p>
      )}
      <p className="mt-5 text-center text-sm">
        <Link href="/" className="font-semibold text-ember">Back to WHERE2</Link>
      </p>
    </section>
  );
}
