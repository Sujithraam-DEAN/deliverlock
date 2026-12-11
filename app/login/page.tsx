'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  ArrowRight,
  Lock,
  Sparkles
} from 'lucide-react';
import PublicFooter from '@/components/PublicFooter';

export default function LoginPage() {
  const router = useRouter();

  useEffect(() => {
    router.prefetch('/dashboard');
  }, [router]);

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
        <div className="glass-card rounded-2xl p-8 shadow-2xl relative overflow-hidden space-y-6">
          <div className="absolute -top-12 -right-12 w-32 h-32 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

          <div>
            <h2 className="text-xl font-semibold text-white mb-1">Freelancer Workspace</h2>
            <p className="text-xs text-gray-400">
              Access the main video upload, 720p FFmpeg watermarking, and paywall features.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-indigo-950/40 border border-indigo-500/30 space-y-2">
            <div className="flex items-center gap-2 text-indigo-300 font-semibold text-xs">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <span>Direct Dashboard Access Ready</span>
            </div>
            <p className="text-xs text-gray-400 leading-relaxed">
              Login is temporarily bypassed so you can use the automated FFmpeg video preview pipeline and generate paywall links immediately.
            </p>
          </div>

          <Link
            href="/dashboard"
            prefetch={true}
            className="w-full gradient-btn text-white font-medium py-3 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-indigo-600/20"
          >
            <span>Enter Dashboard Now</span>
            <ArrowRight className="w-4 h-4" />
          </Link>

          <div className="flex items-center justify-center gap-2 text-xs text-gray-500 pt-2 border-t border-gray-800">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
            <span>Automated Protection Pipeline Enabled</span>
          </div>
        </div>
        <PublicFooter />
      </div>
    </main>
  );
}
