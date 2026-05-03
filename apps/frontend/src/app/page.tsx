"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiClient } from "@/lib/client/api";
import { supabase } from "@/lib/supabaseClient";
import { TrendingUp, CheckCircle2 } from "lucide-react";

type AuthProviders = {
  email: boolean;
  google: boolean;
};

const authApiBaseUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

async function loadAuthProviders(): Promise<AuthProviders | null> {
  try {
    const response = await fetch(`${authApiBaseUrl}/api/v1/auth/providers`, {
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as
      | { ok: true; data: AuthProviders }
      | { ok: false; error: { message: string } }
      | null;

    if (!response.ok || !payload?.ok) {
      return null;
    }

    return payload.data;
  } catch {
    return null;
  }
}

const features = [
  "GST-ready invoicing & billing",
  "Real-time P&L and cash flow",
  "Automatic receivables tracking",
  "Multi-user access & roles",
];

function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading]                   = useState(true);
  const [signingIn, setSigningIn]               = useState(false);
  const [sendingMagicLink, setSendingMagicLink] = useState(false);
  const [email, setEmail]                       = useState("");
  const [emailSent, setEmailSent]               = useState("");
  const [error, setError]                       = useState(searchParams.get("error") ?? "");
  const [authProviders, setAuthProviders]       = useState<AuthProviders>({ email: true, google: false });

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      supabase.auth.getSession(),
      loadAuthProviders(),
    ]).then(async ([sessionResult, providerConfig]) => {
      if (cancelled) return;

      if (providerConfig) {
        setAuthProviders(providerConfig);
      }

      const session = sessionResult.data.session;
      if (session) {
        try {
          const auth = await apiClient.get<{ role: string | null }>("/api/v1/auth/me");
          if (cancelled) return;
          if (auth.role === "admin") router.replace("/admin");
          else router.replace("/dashboard");
        } catch (caught) {
          if (cancelled) return;
          setError(caught instanceof Error ? caught.message : "Your account could not be opened.");
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const signInWithGoogle = async () => {
    setSigningIn(true);
    setError("");
    setEmailSent("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setError(error.message);
      setSigningIn(false);
    }
  };

  const sendMagicLink = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Enter your work email to receive a sign-in link.");
      return;
    }

    setSendingMagicLink(true);
    setError("");
    setEmailSent("");

    const { error } = await supabase.auth.signInWithOtp({
      email: normalizedEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        shouldCreateUser: false,
      },
    });

    if (error) {
      setError(error.message);
      setSendingMagicLink(false);
      return;
    }

    setEmailSent(normalizedEmail);
    setSendingMagicLink(false);
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-gray-50">
        <div className="w-5 h-5 border-2 border-gray-900 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex">
      {/* Left — Brand panel */}
      <div className="hidden lg:flex lg:w-[460px] xl:w-[500px] bg-gray-900 flex-col justify-between p-10 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center">
            <TrendingUp size={14} className="text-white" />
          </div>
          <span className="text-sm font-semibold text-white">ProfitKeeper</span>
        </div>

        <div>
          <h1 className="text-3xl font-semibold text-white leading-snug mb-4">
            Smart books for<br />growing businesses
          </h1>
          <p className="text-sm text-gray-400 leading-relaxed mb-8">
            GST-compliant bookkeeping designed for Indian SMEs. Track sales, expenses, receivables, and payables — all in one place.
          </p>
          <div className="space-y-3">
            {features.map(f => (
              <div key={f} className="flex items-center gap-3">
                <CheckCircle2 size={14} className="text-gray-400 shrink-0" />
                <span className="text-sm text-gray-400">{f}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-gray-600">Trusted by growing businesses across India</p>
      </div>

      {/* Right — Sign in */}
      <div className="flex-1 flex items-center justify-center bg-gray-50 p-6">
        <div className="w-full max-w-sm">
          {/* Mobile logo */}
          <div className="flex items-center gap-2 mb-8 lg:hidden">
            <div className="w-7 h-7 bg-gray-900 rounded-lg flex items-center justify-center">
              <TrendingUp size={13} className="text-white" />
            </div>
            <span className="text-sm font-semibold text-gray-900">ProfitKeeper</span>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-1">Welcome back</h2>
            <p className="text-sm text-gray-500 mb-6">Sign in to manage your books</p>

            {error && (
              <div className="mb-4 px-3 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-600">
                {error}
              </div>
            )}

            {emailSent && (
              <div className="mb-4 px-3 py-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-700">
                Magic link sent to <span className="font-medium">{emailSent}</span>. Use the latest email invite or sign-in link from ProfitKeeper.
              </div>
            )}

            {authProviders.google && (
              <button
                onClick={signInWithGoogle}
                disabled={signingIn || sendingMagicLink}
                className="w-full flex items-center justify-center gap-3 px-4 py-2.5 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 transition-all duration-200 disabled:opacity-50 cursor-pointer"
              >
                {signingIn ? (
                  <div className="w-4 h-4 border-2 border-gray-300 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                )}
                {signingIn ? "Redirecting…" : "Continue with Google"}
              </button>
            )}

            {authProviders.email && (
              <>
                {authProviders.google && (
                  <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[0.22em] text-gray-400">
                    <div className="h-px flex-1 bg-gray-200" />
                    <span>Email link</span>
                    <div className="h-px flex-1 bg-gray-200" />
                  </div>
                )}

                <div className="space-y-3">
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@company.com"
                    className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-gray-400"
                  />
                  <button
                    type="button"
                    onClick={sendMagicLink}
                    disabled={signingIn || sendingMagicLink}
                    className="w-full rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {sendingMagicLink ? "Sending link…" : "Email me a sign-in link"}
                  </button>
                </div>
              </>
            )}

            {!authProviders.email && !authProviders.google && (
              <div className="mt-4 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700">
                Sign-in is temporarily unavailable for this environment. Enable at least one auth provider in the backend config.
              </div>
            )}

            <p className="mt-4 text-center text-xs text-gray-400">
              Invite-only access. Your email must already be provisioned by a ProfitKeeper admin.
            </p>

            <p className="mt-6 text-center text-xs text-gray-400">
              Your data is encrypted and secure.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={
      <div className="h-screen flex items-center justify-center bg-gray-50">
        <div className="w-5 h-5 border-2 border-gray-900 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <LoginPage />
    </Suspense>
  );
}
