'use client';

import { useState, useRef } from 'react';
import {
  X,
  UploadCloud,
  FileCheck,
  IndianRupee,
  Mail,
  FileText,
  Lock,
  Copy,
  Check,
  AlertCircle,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  Film
} from 'lucide-react';
import { MAX_FILE_SIZE_BYTES } from '@/lib/r2';

interface CreateDeliverableModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function CreateDeliverableModal({ isOpen, onClose, onSuccess }: CreateDeliverableModalProps) {
  const [title, setTitle] = useState('');
  const [amountInr, setAmountInr] = useState('');
  const [clientEmail, setClientEmail] = useState('');

  // Single Raw Deliverable Master file (no manual preview selection)
  const [masterFile, setMasterFile] = useState<File | null>(null);

  // Upload & Server Processing status
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<'uploading' | 'processing' | 'saving' | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Success state
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const masterInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const validateFile = (file: File): string | null => {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `File '${file.name}' exceeds the 2GB limit (${(file.size / (1024 * 1024 * 1024)).toFixed(2)}GB).`;
    }
    return null;
  };

  const handleMasterFileSelect = (file: File) => {
    const err = validateFile(file);
    if (err) {
      setErrorMsg(err);
      return;
    }

    setErrorMsg(null);
    setMasterFile(file);
  };

  const uploadRawFileToServer = async (
    file: File
  ): Promise<{ masterFileKey: string; previewFileKey: string | null }> => {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append('file', file);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/upload', true);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const percent = Math.round((e.loaded / e.total) * 100);
          setUploadProgress(percent);
          if (percent >= 100) {
            setUploadStage('processing');
          }
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && data.success) {
            setUploadProgress(100);
            resolve({
              masterFileKey: data.masterFileKey,
              previewFileKey: data.previewFileKey || null,
            });
          } else {
            reject(new Error(data.error || `Upload failed (HTTP ${xhr.status})`));
          }
        } catch {
          reject(new Error(`Server error processing video upload (HTTP ${xhr.status})`));
        }
      };

      xhr.onerror = () => {
        reject(new Error(`Network error while uploading ${file.name}. Please check your connection.`));
      };

      xhr.send(formData);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg('Please enter a deliverable title.');
      return;
    }

    if (!amountInr || parseFloat(amountInr) <= 0) {
      setErrorMsg('Please enter a valid amount in INR.');
      return;
    }

    if (!masterFile) {
      setErrorMsg('Original raw deliverable file is required.');
      return;
    }

    setUploading(true);
    setUploadStage('uploading');
    setUploadProgress(0);

    try {
      // 1. Upload single raw file to server (server intercepts, vaults raw, & runs automated FFmpeg watermarking)
      const uploadResult = await uploadRawFileToServer(masterFile);

      // 2. Create Deliverable record in Supabase
      setUploadStage('saving');
      const createRes = await fetch('/api/deliverables/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          amountInr,
          clientEmail: clientEmail.trim() || undefined,
          masterFileKey: uploadResult.masterFileKey,
          previewFileKey: uploadResult.previewFileKey,
        }),
      });

      const createData = await createRes.json();
      if (!createRes.ok) {
        throw new Error(createData.error || 'Failed to create deliverable record');
      }

      setCreatedSlug(createData.shareSlug);
      onSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setErrorMsg(msg);
    } finally {
      setUploading(false);
      setUploadStage(null);
    }
  };

  const shareUrl = typeof window !== 'undefined' && createdSlug ? `${window.location.origin}/d/${createdSlug}` : '';

  const copyToClipboard = () => {
    if (shareUrl) {
      navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleResetAndClose = () => {
    setTitle('');
    setAmountInr('');
    setClientEmail('');
    setMasterFile(null);
    setCreatedSlug(null);
    setErrorMsg(null);
    setUploadProgress(0);
    setUploadStage(null);
    setUploading(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="glass-card w-full max-w-xl rounded-2xl p-6 md:p-8 relative shadow-2xl overflow-hidden max-h-[92vh] flex flex-col border border-gray-800">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Create New Deliverable</h2>
              <p className="text-xs text-gray-400">Automatic 720p watermarking & vault protection</p>
            </div>
          </div>
          <button
            onClick={handleResetAndClose}
            className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto pt-4 space-y-6 flex-1 pr-1">
          {createdSlug ? (
            /* Success View */
            <div className="py-6 text-center space-y-5">
              <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto">
                <FileCheck className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">Deliverable Locked & Ready!</h3>
                <p className="text-xs text-gray-300 mt-1">
                  Share this paywall link with your client. Only the automatically watermarked 720p preview is accessible until payment is verified.
                </p>
              </div>

              {/* Link Box */}
              <div className="bg-gray-900/90 p-4 rounded-xl border border-indigo-500/30 space-y-2 text-left">
                <span className="text-xs text-gray-400 font-medium">Shareable Paywall Link</span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="w-full bg-gray-950 border border-gray-800 rounded-lg px-3 py-2 text-xs font-mono text-indigo-300 focus:outline-none"
                  />
                  <button
                    onClick={copyToClipboard}
                    className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-indigo-950/40 border border-indigo-500/20 text-xs text-indigo-300 text-left space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Automated Protection Active</span>
                </div>
                <p className="text-gray-400 text-[11px] leading-relaxed">
                  Your raw master deliverable is securely vaulted in private storage. The platform automatically generated a protected 720p watermarked version with the original audio for client inspection. The raw high-resolution master unlocks immediately upon confirmed payment.
                </p>
              </div>

              <button
                onClick={handleResetAndClose}
                className="w-full py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-white transition-colors"
              >
                Close & View Deliverables
              </button>
            </div>
          ) : (
            /* Form View */
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Title & Amount Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-gray-300 mb-1.5 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Deliverable Title *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. 10s Promo Video Final Master"
                    className="w-full bg-gray-900/90 border border-gray-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-all"
                  />
                </div>

                <div>
                  <label className="text-xs font-medium text-gray-300 mb-1.5 flex items-center gap-1.5">
                    <IndianRupee className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Price (INR) *</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-semibold">₹</span>
                    <input
                      type="number"
                      required
                      min="1"
                      step="any"
                      value={amountInr}
                      onChange={(e) => setAmountInr(e.target.value)}
                      placeholder="2500"
                      className="w-full bg-gray-900/90 border border-gray-700/60 rounded-xl pl-8 pr-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-all font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Client Email */}
              <div>
                <label className="text-xs font-medium text-gray-300 mb-1.5 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Client Email (Optional)</span>
                </label>
                <input
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="client@company.com"
                  className="w-full bg-gray-900/90 border border-gray-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-all"
                />
              </div>

              {/* Single Raw File Upload Zone (No preview file input needed) */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white tracking-wide uppercase">
                    Raw Deliverable Video / File
                  </span>
                  <span className="text-[11px] text-gray-400 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Auto FFmpeg 720p Watermarking</span>
                  </span>
                </div>

                <input
                  ref={masterInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      handleMasterFileSelect(e.target.files[0]);
                    }
                  }}
                />

                {!masterFile ? (
                  /* Drag & Drop Upload Zone */
                  <div
                    onClick={() => masterInputRef.current?.click()}
                    className="p-6 rounded-2xl bg-gray-900/40 border-2 border-dashed border-indigo-500/30 hover:border-indigo-400 hover:bg-gray-900/70 transition-all cursor-pointer text-center space-y-3 group"
                  >
                    <div className="w-12 h-12 rounded-xl bg-indigo-600/10 border border-indigo-500/20 text-indigo-400 flex items-center justify-center mx-auto group-hover:scale-105 transition-transform">
                      <UploadCloud className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Click to select your Raw Deliverable File
                      </p>
                      <p className="text-xs text-gray-400 mt-1">
                        Upload raw video (MP4, MOV, MKV, WebM) or project asset (Max 2GB).
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                      <Sparkles className="w-3 h-3 text-indigo-400" />
                      <span>Zero manual prep: System automatically downscales to 720p & bakes watermark</span>
                    </div>
                  </div>
                ) : (
                  /* Master File Selected View */
                  <div className="p-4 rounded-xl bg-gray-900/80 border border-indigo-500/30 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                          <Film className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate max-w-xs">{masterFile.name}</p>
                          <p className="text-[11px] text-gray-400 font-mono">
                            Raw Master: {(masterFile.size / (1024 * 1024)).toFixed(2)} MB • Auto-protection enabled
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => masterInputRef.current?.click()}
                        disabled={uploading}
                        className="px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 text-xs font-medium text-gray-300 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        Change File
                      </button>
                    </div>

                    {/* Progress indicators during upload & background processing */}
                    {uploading && (
                      <div className="space-y-2 pt-2 border-t border-gray-800">
                        {uploadStage === 'uploading' && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-indigo-300 font-medium">
                              <span className="flex items-center gap-1.5">
                                <UploadCloud className="w-3.5 h-3.5 text-indigo-400 animate-pulse" />
                                <span>Uploading raw file to server & vault...</span>
                              </span>
                              <span className="font-mono">{uploadProgress}%</span>
                            </div>
                            <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden">
                              <div
                                className="bg-indigo-500 h-1.5 transition-all duration-200"
                                style={{ width: `${uploadProgress}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {uploadStage === 'processing' && (
                          <div className="p-3 rounded-lg bg-indigo-950/50 border border-indigo-500/30 space-y-1.5 animate-pulse">
                            <div className="flex items-center justify-between text-xs text-indigo-200 font-medium">
                              <span className="flex items-center gap-2">
                                <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
                                <span>Running FFmpeg 720p watermarking pipeline...</span>
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-400">
                              Downscaling resolution to 720p, overlaying watermark badge, and preserving audio track.
                            </p>
                          </div>
                        )}

                        {uploadStage === 'saving' && (
                          <p className="text-xs text-indigo-300 animate-pulse text-center py-1">
                            Saving deliverable record & finalizing secure paywall link...
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-800">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  disabled={uploading}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-gray-400 hover:text-white hover:bg-gray-800 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !masterFile}
                  className="gradient-btn px-5 py-2.5 rounded-xl text-xs font-semibold text-white flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>{uploadStage === 'processing' ? 'Watermarking Video...' : 'Locking & Uploading...'}</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-4 h-4" />
                      <span>Create Paywall Link</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
