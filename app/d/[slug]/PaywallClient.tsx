'use client';

import { useState, useEffect } from 'react';
import {
  Lock,
  Unlock,
  ShieldCheck,
  FileText,
  CheckCircle2,
  AlertCircle,
  Eye,
  Download,
  ArrowRight,
  Clock,
  Sparkles,
  User,
  Zap,
  Check,
  Info,
  Mail
} from 'lucide-react';
import PublicFooter from '@/components/PublicFooter';

interface PaywallClientProps {
  deliverable: {
    id: string;
    title: string;
    amountCents: number;
    currency: string;
    status: string;
    shareSlug: string;
    rawFileName: string;
    previewFileKey: string | null;
    previewUrl: string | null;
    createdAt: string;
    clientEmail?: string | null;
  };
  freelancer: {
    name: string;
    email: string;
  };
}

declare global {
  interface Window {
    Razorpay?: any;
  }
}

export default function PaywallClient({ deliverable, freelancer }: PaywallClientProps) {
  const [email, setEmail] = useState(deliverable.clientEmail || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [paymentSuccessInfo, setPaymentSuccessInfo] = useState<{
    paymentId: string;
    orderId: string;
  } | null>(null);
  const [pollingStatus, setPollingStatus] = useState<'idle' | 'polling' | 'verified' | 'timeout'>('idle');
  const [directClaimUrl, setDirectClaimUrl] = useState<string | null>(null);
  const [manualVerifying, setManualVerifying] = useState(false);

  const handleManualVerify = async () => {
    setManualVerifying(true);
    try {
      const res = await fetch('/api/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deliverableId: deliverable.id,
          paymentId: paymentSuccessInfo?.paymentId,
        }),
      });
      const data = await res.json();
      if (data.isPaid) {
        if (data.claimUrl) setDirectClaimUrl(data.claimUrl);
        setPollingStatus('verified');
      } else {
        window.location.reload();
      }
    } catch {
      window.location.reload();
    } finally {
      setManualVerifying(false);
    }
  };

  // Poll for webhook fulfillment when payment succeeds
  useEffect(() => {
    if (!paymentSuccessInfo) return;

    setPollingStatus('polling');
    let attempts = 0;
    const maxAttempts = 30; // 60 seconds (every 2s)

    const interval = setInterval(async () => {
      attempts++;
      try {
        const res = await fetch('/api/payments/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deliverableId: deliverable.id,
            paymentId: paymentSuccessInfo.paymentId,
          }),
        });
        const data = await res.json();
        if (data.isPaid) {
          if (data.claimUrl) setDirectClaimUrl(data.claimUrl);
          clearInterval(interval);
          setPollingStatus('verified');
        } else if (attempts >= maxAttempts) {
          clearInterval(interval);
          setPollingStatus('timeout');
        }
      } catch (e) {
        if (attempts >= maxAttempts) {
          clearInterval(interval);
          setPollingStatus('timeout');
        }
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [paymentSuccessInfo, deliverable.id]);

  // Load Razorpay Checkout Script
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.Razorpay) return;

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onerror = () => console.warn('Could not load Razorpay script');
    document.body.appendChild(script);

    return () => {
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, []);

  const formattedAmount = (deliverable.amountCents / 100).toLocaleString('en-IN');
  const isAlreadyPaid = deliverable.status === 'paid';

  const isVideoPreview = deliverable.previewUrl && (
    deliverable.previewUrl.includes('.mp4') ||
    deliverable.previewUrl.includes('.webm') ||
    deliverable.previewUrl.includes('.mov') ||
    deliverable.previewUrl.includes('video')
  );

  const isImagePreview = deliverable.previewUrl && (
    deliverable.previewUrl.includes('.png') ||
    deliverable.previewUrl.includes('.jpg') ||
    deliverable.previewUrl.includes('.jpeg') ||
    deliverable.previewUrl.includes('.webp') ||
    deliverable.previewUrl.includes('.gif') ||
    deliverable.previewUrl.includes('image')
  );

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    setLoading(true);

    try {
      // 1. Create Razorpay order via backend (RAZORPAY_KEY_SECRET is kept strictly server-side)
      const orderRes = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deliverableId: deliverable.id,
          clientEmail: email.trim(),
        }),
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        throw new Error(orderData.error || 'Failed to initiate checkout order.');
      }

      if (!window.Razorpay) {
        throw new Error('Razorpay Checkout SDK is still loading. Please retry in a moment.');
      }

      // 2. Open standard Razorpay Checkout modal
      const options = {
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'DeliverLock Vault',
        description: deliverable.title,
        order_id: orderData.orderId,
        prefill: {
          email: email.trim(),
        },
        theme: {
          color: '#6366f1',
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
            setFeedbackMsg('Checkout was closed. The deliverable remains safely locked.');
          },
        },
        // Client-side callback for UI feedback ONLY (Non-negotiable rule: "paid" status is never set here)
        handler: (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setLoading(false);
          setPaymentSuccessInfo({
            paymentId: response.razorpay_payment_id,
            orderId: response.razorpay_order_id,
          });
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', (response: any) => {
        setLoading(false);
        setErrorMsg(`Payment failed: ${response.error?.description || 'Transaction declined.'}`);
      });
      rzp.open();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Checkout encountered an issue.';
      setErrorMsg(msg);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col justify-between max-w-5xl mx-auto space-y-8">
      {/* Top Navbar */}
      <header className="flex items-center justify-between pb-6 border-b border-gray-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shadow-lg shadow-indigo-500/10">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              Deliver<span className="gradient-text">Lock</span>
            </h1>
            <p className="text-[11px] text-gray-400">Trust Layer for Freelance Deliverables</p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-gray-400 bg-gray-900/80 px-3.5 py-1.5 rounded-full border border-gray-800">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>256-bit Encrypted Delivery</span>
        </div>
      </header>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Deliverable & Preview */}
        <div className="lg:col-span-7 space-y-6">
          {/* Header Info */}
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-500/10 border border-indigo-500/30 text-indigo-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Payment-Gated Deliverable</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              {deliverable.title}
            </h2>
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <User className="w-3.5 h-3.5 text-indigo-400" />
              <span>Prepared by <strong className="text-gray-200">{freelancer.name}</strong></span>
              <span>•</span>
              <span>{new Date(deliverable.createdAt).toLocaleDateString()}</span>
            </div>
          </div>

          {/* Preview Section */}
          {deliverable.previewUrl ? (
            <div className="glass-card rounded-2xl p-4 md:p-6 border border-gray-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-indigo-400" />
                  <span>Watermarked Preview Sample</span>
                </span>
                <span className="text-[10px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20 font-medium">
                  Watermarked / Sample
                </span>
              </div>

              <div className="relative rounded-xl overflow-hidden bg-black/60 border border-gray-800 min-h-[220px] flex items-center justify-center">
                {isVideoPreview ? (
                  <div className="relative w-full flex items-center justify-center">
                    <video
                      src={deliverable.previewUrl}
                      controls
                      controlsList="nodownload"
                      onContextMenu={(e) => e.preventDefault()}
                      className="w-full max-h-[360px] object-contain rounded-lg"
                    />
                    <div className="absolute top-3 right-3 pointer-events-none px-2.5 py-1 rounded-md bg-black/75 backdrop-blur-md border border-amber-500/30 text-[10px] font-mono text-amber-300 font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-lg">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      <span>Low-Res Watermarked Preview</span>
                    </div>
                  </div>
                ) : isImagePreview ? (
                  <div
                    className="relative w-full flex items-center justify-center p-2 select-none"
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={deliverable.previewUrl}
                      alt="Sample Preview"
                      draggable={false}
                      className="max-h-[360px] w-auto object-contain rounded-lg shadow-lg"
                    />
                    <div className="absolute top-3 right-3 pointer-events-none px-2.5 py-1 rounded-md bg-black/75 backdrop-blur-md border border-amber-500/30 text-[10px] font-mono text-amber-300 font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-lg">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      <span>Low-Res Watermarked Preview</span>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-20 select-none">
                      <span className="text-3xl font-black text-white/50 rotate-[-25deg] tracking-widest uppercase">
                        PREVIEW SAMPLE
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-8 text-center space-y-3">
                    <FileText className="w-12 h-12 text-indigo-400 mx-auto" />
                    <div>
                      <p className="text-sm font-medium text-white">Preview Document Available</p>
                      <p className="text-xs text-gray-400 mt-0.5">Inspect the preview sample below</p>
                    </div>
                    <a
                      href={deliverable.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-white rounded-xl transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Preview Sample</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="glass-card rounded-2xl p-5 border border-gray-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-300 flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-indigo-400" />
                  <span>Deliverable Preview</span>
                </span>
                <span className="text-[10px] text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-md border border-indigo-500/20 font-medium">
                  Vault Locked
                </span>
              </div>
              <div className="p-6 rounded-xl bg-gray-950/70 border border-gray-800/80 text-center space-y-2">
                <Lock className="w-8 h-8 text-indigo-400 mx-auto" />
                <p className="text-xs font-semibold text-white">Full Deliverable Locked in Cloud Vault</p>
                <p className="text-[11px] text-gray-400 max-w-sm mx-auto">
                  Original high-resolution file is encrypted. Complete payment below to unlock and receive immediate master download access.
                </p>
              </div>
            </div>
          )}

          {/* Locked Raw Master Card */}
          <div className="glass-card rounded-2xl p-5 border border-indigo-500/30 relative overflow-hidden">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${isAlreadyPaid ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-indigo-600/20 text-indigo-400 border-indigo-500/30'}`}>
                  {isAlreadyPaid ? <Unlock className="w-6 h-6 text-emerald-400" /> : <Lock className="w-6 h-6 text-indigo-400" />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white tracking-wide uppercase">
                      Raw Master Deliverable
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${isAlreadyPaid ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'}`}>
                      {isAlreadyPaid ? 'Unlocked' : 'Encrypted & Locked'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-300 font-mono truncate mt-0.5">
                    {deliverable.rawFileName}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-xs text-gray-400 mt-3 pt-3 border-t border-gray-800/80">
              The high-resolution original master file is stored securely in our private Cloudflare R2 vault. Instant access and a secure 48-hour download token are unlocked immediately upon payment verification.
            </p>
          </div>
        </div>

        {/* Right Column: Checkout & Payment Action */}
        <div className="lg:col-span-5 space-y-6">
          <div className="glass-card rounded-2xl p-6 md:p-8 border border-gray-800 shadow-2xl space-y-6 relative overflow-hidden">
            <div className="absolute -top-16 -right-16 w-36 h-36 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />

            {/* Price Box */}
            <div className="space-y-1">
              <span className="text-xs text-gray-400 font-medium">Total Amount Due</span>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-white tracking-tight">
                  ₹{formattedAmount}
                </span>
                <span className="text-xs text-gray-400 font-mono uppercase">INR</span>
              </div>
              <p className="text-xs text-gray-400">One-time payment for full perpetual access</p>
            </div>

            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {feedbackMsg && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{feedbackMsg}</span>
              </div>
            )}

            {paymentSuccessInfo ? (
              /* Phase 4 Verification & Download Claim View */
              <div className="py-4 text-center space-y-4">
                {pollingStatus === 'verified' ? (
                  <>
                    <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/10">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-white">Payment Confirmed!</h3>
                      <p className="text-xs text-emerald-400 font-medium mt-1">
                        Your payment was verified by the bank ledger.
                      </p>
                    </div>

                    {directClaimUrl && (
                      <a
                        href={directClaimUrl}
                        className="gradient-btn w-full py-3.5 px-4 rounded-xl text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/20 hover:scale-[1.02] transition-transform cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download Raw Master Deliverable</span>
                      </a>
                    )}

                    <div className="p-4 bg-indigo-950/40 rounded-2xl border border-indigo-500/30 text-left space-y-2">
                      <div className="flex items-center gap-2 text-indigo-300 font-semibold text-sm">
                        <Mail className="w-4 h-4 text-indigo-400" />
                        <span>Backup link sent to your email</span>
                      </div>
                      <p className="text-xs text-gray-300 leading-relaxed">
                        To protect deliverable security, a backup download link has also been emailed directly to{' '}
                        <strong className="text-white font-mono">{email}</strong>.
                      </p>
                      <div className="pt-1 text-[11px] text-gray-400 space-y-0.5">
                        <p>• Access valid for <strong>48 hours</strong></p>
                        <p>• Limit of <strong>3 downloads</strong> maximum</p>
                        <p>• Please check your inbox and Spam / Promotions folder</p>
                      </div>
                    </div>

                    <div className="p-3 bg-gray-950/80 rounded-xl border border-gray-800 text-left font-mono text-[11px] space-y-1 text-gray-400">
                      <div><span className="text-gray-500">Payment ID:</span> <span className="text-emerald-300">{paymentSuccessInfo.paymentId}</span></div>
                      <div><span className="text-gray-500">Status:</span> <span className="text-emerald-400 font-semibold">PAID & SENT TO EMAIL</span></div>
                    </div>
                  </>
                ) : pollingStatus === 'timeout' ? (
                  <>
                    <div className="w-12 h-12 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Webhook Confirmation Pending</h3>
                      <p className="text-xs text-gray-300 mt-1">
                        Payment was captured, but the webhook notification has not reached this server yet.
                      </p>
                    </div>
                    <div className="p-3 bg-gray-950/80 rounded-xl border border-amber-500/20 text-left text-xs space-y-1 text-gray-300">
                      <p className="text-amber-300 font-semibold">Razorpay Webhook Checklist:</p>
                      <p>1. In Razorpay Dashboard, set Webhook URL to: <code className="text-indigo-300 break-all">https://snaking-gong-dazzler.ngrok-free.dev/api/webhooks/razorpay</code></p>
                      <p>2. Set Secret to: <code className="text-indigo-300 break-all">2eff11885bf2bfa4f761f9b65a8c6ad5c192d8d0069cd5857c56dd19f0a3a2ab</code></p>
                    </div>
                    <div className="flex items-center justify-center gap-3 pt-2">
                      <button
                        onClick={handleManualVerify}
                        disabled={manualVerifying}
                        className="px-4 py-2 gradient-btn text-white rounded-xl text-xs font-semibold cursor-pointer shadow-lg shadow-indigo-500/20"
                      >
                        {manualVerifying ? 'Checking with Bank...' : 'Verify & Unlock Now'}
                      </button>
                      <button
                        onClick={() => window.location.reload()}
                        className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Refresh
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center mx-auto">
                      <span className="w-6 h-6 border-2 border-indigo-400/30 border-t-indigo-400 rounded-full animate-spin" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-white">Payment Authorized!</h3>
                      <p className="text-xs text-gray-300 mt-1">
                        Verifying bank webhook and generating your secure download token...
                      </p>
                    </div>

                    <div className="p-3 bg-gray-950/80 rounded-xl border border-gray-800 text-left font-mono text-[11px] space-y-1 text-gray-300">
                      <div><span className="text-gray-500">Payment ID:</span> <span className="text-emerald-300">{paymentSuccessInfo.paymentId}</span></div>
                      <div><span className="text-gray-500">Order ID:</span> <span className="text-indigo-300">{paymentSuccessInfo.orderId}</span></div>
                      <div><span className="text-gray-500">Email:</span> <span>{email}</span></div>
                    </div>

                    <p className="text-[11px] text-gray-400 animate-pulse">
                      Waiting for server webhook confirmation...
                    </p>
                  </>
                )}
              </div>
            ) : isAlreadyPaid ? (
              /* Already Unlocked View */
              <div className="py-4 text-center space-y-4">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Deliverable Unlocked!</h3>
                  <p className="text-xs text-gray-400 mt-1">
                    Payment has already been confirmed for this deliverable.
                  </p>
                </div>
              </div>
            ) : (
              /* Checkout Form */
              <form onSubmit={handleCheckout} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-300 block">
                    Your Email Address *
                  </label>
                  <p className="text-[11px] text-gray-400">
                    Your payment receipt and download token link will be sent here.
                  </p>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@company.com"
                    className="w-full bg-gray-950/80 border border-gray-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-all"
                  />
                </div>

                {/* Primary Unlock CTA Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="gradient-btn w-full py-3.5 px-5 rounded-xl text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer shadow-xl shadow-indigo-600/30 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Opening Razorpay Checkout...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 fill-white" />
                      <span>Pay & unlock</span>
                      <ArrowRight className="w-4 h-4 ml-1" />
                    </>
                  )}
                </button>

                {/* Security Trust Badges */}
                <div className="pt-2 border-t border-gray-800 space-y-2 text-xs text-gray-400">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Razorpay Official Checkout (Cards, UPI, Netbanking)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-indigo-400 shrink-0" />
                    <span>Instant tokenized download active for 48 hours</span>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
        <PublicFooter />
      </div>
    </div>
  );
}
