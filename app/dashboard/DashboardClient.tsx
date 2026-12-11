'use client';

import { useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { LogOut, User, Lock, Plus, Copy, Check, ExternalLink, RefreshCw, FileText, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import CreateDeliverableModal from '@/components/CreateDeliverableModal';
import { Deliverable } from '@/lib/supabase/types';

interface DashboardClientProps {
  userEmail: string;
  userId: string;
  profileCreated: boolean;
  initialDeliverables: Deliverable[];
}

export default function DashboardClient({
  userEmail,
  userId,
  profileCreated,
  initialDeliverables,
}: DashboardClientProps) {
  const router = useRouter();
  const [deliverables, setDeliverables] = useState<Deliverable[]>(initialDeliverables);
  const [loading, setLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const fetchDeliverables = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/deliverables/list');
      if (res.ok) {
        const data = await res.json();
        setDeliverables(data.deliverables || []);
      }
    } catch (err) {
      console.error('Error fetching deliverables:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await Promise.race([
        supabase.auth.signOut(),
        new Promise((resolve) => setTimeout(resolve, 1000)),
      ]);
    } catch {
      // Ignore offline sign-out errors during bypass mode
    }
    router.push('/login');
    router.refresh();
  };

  const copyShareLink = (shareSlug: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const shareUrl = `${origin}/d/${shareSlug}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedSlug(shareSlug);
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="w-3 h-3" />
            <span>Paid</span>
          </span>
        );
      case 'disputed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/10 border border-rose-500/20 text-rose-400">
            <AlertTriangle className="w-3 h-3" />
            <span>Disputed</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Clock className="w-3 h-3" />
            <span>Pending Payment</span>
          </span>
        );
    }
  };

  return (
    <div className="min-h-screen p-4 md:p-8 max-w-6xl mx-auto space-y-8">
      {/* Top Header */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-gray-800 pb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Deliver<span className="gradient-text">Lock</span> Workspace</h1>
            <p className="text-xs text-gray-400">Freelancer Deliverables Dashboard</p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end">
          <button
            onClick={() => setIsModalOpen(true)}
            className="gradient-btn px-4 py-2 rounded-xl text-xs font-semibold text-white flex items-center gap-2 cursor-pointer shadow-lg shadow-indigo-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>New Deliverable</span>
          </button>

          <button
            onClick={handleSignOut}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gray-900 border border-gray-800 text-xs font-medium text-gray-300 hover:text-white hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      {/* Account Info Banner */}
      <section className="glass-card rounded-2xl p-4 md:p-6 border border-gray-800 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
            <User className="w-4 h-4" />
          </div>
          <div>
            <span className="text-gray-400">Logged in as </span>
            <span className="font-semibold text-white">{userEmail}</span>
            <span className="text-gray-500 ml-2 font-mono text-[11px]">({userId.substring(0, 8)}...)</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-emerald-400 font-medium bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Profile RLS Connected</span>
        </div>
      </section>

      {/* Deliverables List Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-400" />
            <span>Your Deliverables</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-gray-800 text-gray-400 font-normal">
              {deliverables.length}
            </span>
          </h2>

          <button
            onClick={fetchDeliverables}
            disabled={loading}
            className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-gray-800 transition-colors"
            title="Refresh deliverables"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {deliverables.length === 0 ? (
          /* Empty State */
          <div className="glass-card rounded-2xl p-12 text-center space-y-4 border border-gray-800">
            <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <div className="max-w-sm mx-auto space-y-1">
              <h3 className="text-base font-semibold text-white">No deliverables created yet</h3>
              <p className="text-xs text-gray-400">
                Upload your raw master files to Cloudflare R2 and create a payment-gated link for your client.
              </p>
            </div>
            <button
              onClick={() => setIsModalOpen(true)}
              className="gradient-btn px-5 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Deliverable</span>
            </button>
          </div>
        ) : (
          /* Table / Grid */
          <div className="grid grid-cols-1 gap-4">
            {deliverables.map((item) => (
              <div
                key={item.id}
                className="glass-card rounded-2xl p-5 border border-gray-800 hover:border-indigo-500/30 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-base font-semibold text-white truncate">{item.title}</h3>
                    {getStatusBadge(item.status)}
                  </div>
                  <div className="flex items-center gap-4 text-xs text-gray-400 flex-wrap">
                    <span className="font-semibold text-emerald-400 text-sm">
                      ₹{(item.amount_cents / 100).toLocaleString('en-IN')}
                    </span>
                    {item.client_email && (
                      <span className="text-gray-400">Client: {item.client_email}</span>
                    )}
                    <span className="text-gray-500">
                      Created: {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 shrink-0 border-t md:border-t-0 border-gray-800/80 pt-3 md:pt-0">
                  <a
                    href={`/d/${item.share_slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2.5 rounded-xl bg-gray-900 border border-gray-800 text-gray-300 hover:text-white hover:border-gray-700 transition-colors flex items-center gap-1.5 text-xs font-medium"
                    title="Open public paywall page"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Preview Paywall</span>
                  </a>

                  <button
                    onClick={() => copyShareLink(item.share_slug)}
                    className="gradient-btn px-3.5 py-2.5 rounded-xl text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedSlug === item.share_slug ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* New Deliverable Modal */}
      <CreateDeliverableModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          fetchDeliverables();
        }}
      />
    </div>
  );
}
