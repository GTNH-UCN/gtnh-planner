"use client";

import { tr } from "@/lib/i18n";
import { useLocaleRevision } from "@/lib/i18n/use-locale";
import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { PORTAL_MODE } from "@/lib/base-path";
import { loginCommunityUser, registerCommunityUser } from "@/lib/community/client";
import type { CommunityUser } from "@/lib/community/types";
import { useCommunityAuthStore } from "@/store/community-auth-store";

/** Session state shared across headers, the share dialog, and the hub. */
export function useCommunityUser() {
  const user = useCommunityAuthStore((state) => state.user);
  const isLoading = useCommunityAuthStore((state) => !state.hasHydrated && !(PORTAL_MODE && state.waitingToRetry));
  const hydrate = useCommunityAuthStore((state) => state.hydrate);
  const setUser = useCommunityAuthStore((state) => state.setUser);
  const endSession = useCommunityAuthStore((state) => state.signOut);

  useEffect(() => {
    // 等待重试期间打开另一个弹窗，沿用同一次账号检查。
    if (isLoading) void hydrate();
  }, [hydrate, isLoading]);

  const signOut = async () => {
    try {
      await endSession();
    } catch {
      window.alert(tr("Could not sign out. Try again."));
    }
  };

  return { user, isLoading, setUser, signOut };
}

/**
 * Inline username+password form covering both sign in and account creation.
 * Deliberately minimal: no email, no reset — pick a name, pick a password.
 */
export function AuthForm({ onSignedIn }: { onSignedIn: (user: CommunityUser) => void }) {
  const localeRevision = useLocaleRevision();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [isBusy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const user =
        mode === "login"
          ? await loginCommunityUser(username, password)
          : await registerCommunityUser(username, password);
      onSignedIn(user);
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="flex gap-3 text-sm">
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            name="auth-mode"
            checked={mode === "login"}
            onChange={() => setMode("login")}
          />
          {"" + tr("Sign in") + " "}</label>
        <label className="flex items-center gap-1.5">
          <input
            type="radio"
            name="auth-mode"
            checked={mode === "register"}
            onChange={() => setMode("register")}
          />
          {"" + tr("Create account") + " "}</label>
      </div>
      <input
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        placeholder={tr("Username")}
        autoComplete="username"
        maxLength={24}
        className="w-full rounded border border-line-strong bg-surface-sunken px-2 py-1.5 text-sm"
      />
      <input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder={tr("Password")}
        autoComplete={mode === "login" ? "current-password" : "new-password"}
        maxLength={128}
        className="w-full rounded border border-line-strong bg-surface-sunken px-2 py-1.5 text-sm"
      />
      {error ? <p className="text-sm text-red-500">{tr(error)}</p> : null}
      <button
        type="submit"
        disabled={isBusy || username.trim().length < 3 || password.length < 6}
        className="inline-flex items-center gap-2 rounded border border-cyan-700 bg-cyan-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isBusy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
        {mode === "login" ? tr("Sign in") : tr("Create account")}
      </button>
    </form>
  );
}
