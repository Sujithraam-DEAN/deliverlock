'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  ShieldCheck,
  Mail,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Lock,
  KeyRound,
  Zap,
  Clock
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isConfigured, setIsConfigured] = useState<boolean>(true);
  const [cooldown, setCooldown] = useState<number>(0);
  const [isRateLimited, setIsRateLimited] = useState<boolean>(false);
  const [devLoginLoading, setDevLoginLoading] = useState(false);

  // 1. Check existing session and listen for automatic sign-in
  useEffect(() => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl || supabaseUrl.includes('placeholder')) {
      setIsConfigured(false);
    }

    const supabase = createClient();

    // Check if session already active
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        router.replace('/dashboard');
      }
    });

    // Listen for auth state changes (e.g. from magic link click or token in URL)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) {
        router.replace('/dashboard');
        router.refresh();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [router]);

  // Cooldown countdown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleMagicLinkLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setLoading(true);
    setErrorMsg(null);
    setIsRateLimited(false);

    try {
      const supabase = createClient();
      const origin = typeof window !== 'undefined' ? window.location.origin : '';

      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
        },
      });

      if (error) {
        throw error;
      }

      setSubmitted(true);
      setCooldown(60);
    } catch (err: unknown) {
      const rawMessage = err instanceof Error ? err.message : String(err);
      if (rawMessage.toLowerCase().includes('rate limit')) {
        setIsRateLimited(true);
        setErrorMsg('Supabase built-in email rate limit reached. Click "Instant Fast-Login" below to sign in immediately without waiting.');
      } else if (rawMessage.toLowerCase().includes('failed to fetch')) {
        setErrorMsg('Failed to connect to Supabase. Please verify your connection.');
      } else {
        setErrorMsg(rawMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  // Direct, reliable Fast Login (bypasses SMTP and establishes session via verified OTP)
  const handleDevFastLogin = async () => {
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter your email above first.');
      return;
    }

    setDevLoginLoading(true);
    setErrorMsg(null);

    try {
      const supabase = createClient();

      // 1. Get OTP from server admin API
      const res = await fetch('/api/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Fast sign-in failed');
      }

      if (data.otp) {
        // 2. Verify OTP client-side directly — sets session cookies without external redirects
        const { data: verifyData, error: verifyError } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: data.otp,
          type: 'email',
        });

        if (verifyError) {
          throw verifyError;
        }

        if (verifyData.session) {
          router.replace('/dashboard');
          router.refresh();
          return;
        }
      }

      if (data.actionLink) {
        window.location.href = data.actionLink;
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Fast sign-in encountered an error.';
      setErrorMsg(msg);
    } finally {
      setDevLoginLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo / Branding */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 mb-4 shadow-lg shadow-indigo-500/10">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Deliver<span className="gradient-text">Lock</span>
          </h1>
          <p className="text-sm text-gray-400 mt-2">
            Payment-gated file delivery platform for freelancers
          </p>
        </div>

        {/* Auth Card */}
        <div className="glass-card rounded-2xl p-8 shadow-2xl relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

          {!isConfigured && (
            <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-400">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>Supabase Configuration Required</span>
              </div>
              <p>
                Please verify <code className="bg-amber-950/60 px-1.5 py-0.5 rounded text-amber-300 font-mono">.env.local</code> credentials.
              </p>
            </div>
          )}

          {submitted ? (
            <div className="text-center py-4 space-y-4">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-semibold text-white">Check your email</h2>
              <p className="text-sm text-gray-300">
                We sent a magic sign-in link to <span className="font-medium text-white">{email}</span>.
              </p>
              <div className="p-3 bg-indigo-950/40 border border-indigo-500/20 rounded-xl text-xs text-indigo-300">
                Click the link in your email once. You will be logged in immediately without needing to re-enter your email.
              </div>

              {cooldown > 0 && (
                <p className="text-xs text-gray-500 flex items-center justify-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-gray-400" />
                  <span>Resend available in {cooldown}s</span>
                </p>
              )}

              <div className="pt-2 space-y-2">
                <button
                  type="button"
                  onClick={handleDevFastLogin}
                  disabled={devLoginLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-xs font-semibold text-indigo-200 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{devLoginLoading ? 'Authorizing Session...' : 'Open Workspace Instantly (Fast-Login)'}</span>
                </button>

                <button
                  onClick={() => setSubmitted(false)}
                  className="text-xs text-gray-400 hover:text-white transition-colors underline pt-1 cursor-pointer block mx-auto"
                >
                  Use a different email address
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleMagicLinkLogin} className="space-y-6">
              <div>
                <h2 className="text-xl font-semibold text-white mb-1">Freelancer Login</h2>
                <p className="text-xs text-gray-400">
                  Enter your email address once to access your DeliverLock dashboard.
                </p>
              </div>

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex flex-col gap-2">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{errorMsg}</span>
                  </div>

                  {isRateLimited && (
                    <button
                      type="button"
                      onClick={handleDevFastLogin}
                      disabled={devLoginLoading}
                      className="mt-1 py-2 px-3 rounded-lg bg-indigo-600 text-white font-medium text-xs flex items-center justify-center gap-1.5 hover:bg-indigo-500 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{devLoginLoading ? 'Authorizing...' : 'Fast-Login Instantly (Bypass Rate Limit)'}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-medium text-gray-300 block">Work Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-gray-900/80 border border-gray-700/60 rounded-xl py-2.5 pl-10 pr-4 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <button
                  type="submit"
                  disabled={loading || cooldown > 0}
                  className="w-full gradient-btn text-white font-medium py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
                >
                  {loading ? (
                    <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>{cooldown > 0 ? `Wait ${cooldown}s` : 'Send Magic Link'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {/* Instant Fast-Login button */}
                <button
                  type="button"
                  onClick={handleDevFastLogin}
                  disabled={devLoginLoading}
                  className="w-full py-2.5 px-3 rounded-xl bg-gray-900 hover:bg-gray-800 border border-gray-800 text-xs font-semibold text-gray-200 hover:text-white flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span>{devLoginLoading ? 'Authorizing Session...' : 'Instant Fast-Login'}</span>
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs text-gray-500 pt-2">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
                <span>Protected by Supabase Auth & RLS</span>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
