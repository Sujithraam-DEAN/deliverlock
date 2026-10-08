'use client';

import { useState } from 'react';
import {
  Download,
  CheckCircle2,
  Lock,
  Clock,
  ShieldCheck,
  AlertCircle,
  Copy,
  Check,
  FileCheck,
  HardDrive
} from 'lucide-react';
import PublicFooter from '@/components/PublicFooter';

interface DownloadClientProps {
  token: string;
  deliverable: {
    id: string;
    title: string;
    amountCents: number;
    rawFileName: string;
    shareSlug: string;
  };
  tokenDetails: {
    clientEmail: string;
    downloadCount: number;
    maxDownloads: number;
    expiresAt: string;
    isExpired: boolean;
    isExhausted: boolean;
  };
}

export default function DownloadClient({ token, deliverable, tokenDetails }: DownloadClientProps) {
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadCount, setDownloadCount] = useState(tokenDetails.downloadCount);
  const [copied, setCopied] = useState(false);

  // Dispute reporting state
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  const [disputeSubmitted, setDisputeSubmitted] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);

  const remainingDownloads = Math.max(0, tokenDetails.maxDownloads - downloadCount);
  const isExpired = tokenDetails.isExpired;
  const isExhausted = remainingDownloads <= 0 || tokenDetails.isExhausted;

  const handleReportDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeReason || disputeReason.trim().length < 5) {
      setDisputeError('Please enter a reason of at least 5 characters.');
      return;
    }

    setDisputeSubmitting(true);
    setDisputeError(null);

    try {
      const res = await fetch('/api/disputes/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          reason: disputeReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit dispute.');
      }

      setDisputeSubmitted(true);
      setShowDisputeForm(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error submitting dispute.';
      setDisputeError(msg);
    } finally {
      setDisputeSubmitting(false);
    }
  };

  const handleDownload = async () => {
    setErrorMsg(null);
    setDownloading(true);

    try {
      // Fetch ephemeral download URL
      const res = await fetch(`/api/download/${token}?json=true`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate download link.');
      }

      setDownloadCount(data.downloadCount || downloadCount + 1);

      // Trigger file download in browser
      const link = document.createElement('a');
      link.href = data.downloadUrl;
      link.download = deliverable.rawFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Download failed.';
      setErrorMsg(msg);
    } finally {
      setDownloading(false);
    }
  };

  const copyLink = () => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <main className="min-h-screen p-4 md:p-8 flex flex-col justify-between max-w-4xl mx-auto space-y-8">
      {/* Top Navbar */}
      <header className="flex items-center justify-between pb-6 border-b border-gray-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shadow-lg shadow-emerald-500/10">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              Deliver<span className="gradient-text">Lock</span> Vault
            </h1>
            <p className="text-[11px] text-gray-400">Secure Deliverable Unlocked</p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-gray-400 bg-gray-900/80 px-3.5 py-1.5 rounded-full border border-gray-800">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Payment Verified</span>
        </div>
      </header>

      {/* Main Content Card */}
      <div className="w-full glass-card rounded-3xl p-6 md:p-10 border border-gray-800 shadow-2xl relative overflow-hidden space-y-8">
        <div className="absolute -top-20 -right-20 w-44 h-44 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Success Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <FileCheck className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Master Files Ready for Download</h2>
              <p className="text-xs text-emerald-300/80">
                Payment receipt and access token registered for <span className="font-semibold text-white">{tokenDetails.clientEmail}</span>
              </p>
            </div>
          </div>

          <button
            onClick={copyLink}
            className="px-3.5 py-2 rounded-xl bg-gray-900 border border-gray-700 hover:border-gray-500 text-xs font-medium text-gray-200 flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer self-start sm:self-center"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Link Copied!' : 'Copy Access Link'}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Deliverable Meta Grid */}
        <div className="space-y-4">
          <div>
            <span className="text-xs font-semibold text-indigo-400 tracking-wide uppercase">Deliverable</span>
            <h3 className="text-2xl font-black text-white mt-1">{deliverable.title}</h3>
          </div>

          {/* Master File Pill */}
          <div className="p-4 rounded-2xl bg-gray-950/80 border border-indigo-500/30 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
                <HardDrive className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate font-mono">
                  {deliverable.rawFileName}
                </p>
                <p className="text-[11px] text-gray-400">Original Raw Master Asset</p>
              </div>
            </div>

            <div className="text-right shrink-0">
              <span className="text-xs font-bold text-emerald-400 font-mono">
                ₹{(deliverable.amountCents / 100).toLocaleString('en-IN')} Paid
              </span>
            </div>
          </div>
        </div>

        {/* Token Limits Status Indicators */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-gray-900/60 border border-gray-800 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-400 flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-indigo-400" />
                <span>Remaining Downloads</span>
              </span>
              <span className={`font-bold font-mono ${remainingDownloads > 0 ? 'text-white' : 'text-rose-400'}`}>
                {remainingDownloads} of {tokenDetails.maxDownloads}
              </span>
            </div>
            <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden mt-2">
              <div
                className={`h-1.5 transition-all duration-300 ${remainingDownloads > 0 ? 'bg-indigo-500' : 'bg-rose-500'}`}
                style={{ width: `${(remainingDownloads / tokenDetails.maxDownloads) * 100}%` }}
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-gray-900/60 border border-gray-800 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-gray-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>Access Expiry</span>
              </span>
              <span className="font-semibold text-gray-200">
                {new Date(tokenDetails.expiresAt).toLocaleDateString()} at {new Date(tokenDetails.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <p className="text-[11px] text-gray-500 mt-1">48-hour ephemeral security window</p>
          </div>
        </div>

        {/* Primary Download Button */}
        <div>
          {isExpired ? (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs text-center space-y-1">
              <p className="font-bold">This download link has expired.</p>
              <p className="text-gray-400">The 48-hour access window has passed. Please contact the freelancer to refresh your token.</p>
            </div>
          ) : isExhausted ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs text-center space-y-1">
              <p className="font-bold">Download limit reached ({tokenDetails.maxDownloads} downloads used).</p>
              <p className="text-gray-400">If you need an additional download, please contact the freelancer.</p>
            </div>
          ) : (
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="gradient-btn w-full py-4 px-6 rounded-2xl text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer shadow-xl shadow-indigo-600/30 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50"
            >
              {downloading ? (
                <>
                  <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Connecting to Cloudflare R2 Vault...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download Master File ({deliverable.rawFileName})</span>
                </>
              )}
            </button>
          )}
        </div>

        {/* Dispute / Problem Reporting Action */}
        <div className="pt-2 border-t border-gray-800/60">
          {disputeSubmitted ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1">
              <div className="flex items-center gap-2 font-semibold text-amber-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Problem Reported</span>
              </div>
              <p>Your dispute has been logged with platform administrators. Payout holds are active while under review. You retain full download access.</p>
            </div>
          ) : showDisputeForm ? (
            <form onSubmit={handleReportDispute} className="p-4 rounded-2xl bg-gray-900 border border-gray-800 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                  <span>Report a problem with this file</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setShowDisputeForm(false)}
                  className="text-xs text-gray-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>

              {disputeError && (
                <p className="text-[11px] text-rose-400 bg-rose-500/10 p-2 rounded-lg border border-rose-500/20">
                  {disputeError}
                </p>
              )}

              <textarea
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Describe the issue (e.g. wrong version, corrupted file, missing assets)..."
                rows={3}
                required
                className="w-full bg-gray-950 border border-gray-800 rounded-xl p-2.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-amber-500 transition-all"
              />

              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={disputeSubmitting}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-semibold text-amber-200 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {disputeSubmitting ? 'Submitting...' : 'Submit Report'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between text-xs text-gray-400">
              <span>Have an issue with this deliverable?</span>
              <button
                type="button"
                onClick={() => setShowDisputeForm(true)}
                className="text-xs text-amber-400 hover:text-amber-300 hover:underline font-medium cursor-pointer"
              >
                Report a problem
              </button>
            </div>
          )}
        </div>

        {/* Security Footer Note */}
        <div className="pt-4 border-t border-gray-800/80 flex items-center justify-center gap-2 text-xs text-gray-500 text-center">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Direct encrypted streaming via Cloudflare R2 private presigned URLs</span>
        </div>
        <PublicFooter />
      </div>
    </main>
  );
}
