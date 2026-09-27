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
  Eye,
  ShieldAlert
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

  // Files
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [masterFile, setMasterFile] = useState<File | null>(null);

  // Upload status
  const [uploading, setUploading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState<number>(0);
  const [masterProgress, setMasterProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Success state
  const [createdSlug, setCreatedSlug] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const previewInputRef = useRef<HTMLInputElement>(null);
  const masterInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const validateFile = (file: File): string | null => {
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return `File '${file.name}' exceeds the 2GB limit (${(file.size / (1024 * 1024 * 1024)).toFixed(2)}GB).`;
    }
    return null;
  };

  const uploadFileToR2 = async (file: File, uploadType: 'preview' | 'master', setProgress: (p: number) => void): Promise<string> => {
    // 1. Get Presigned URL
    const presignedRes = await fetch('/api/upload/presigned-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        fileSize: file.size,
        uploadType,
      }),
    });

    const presignedData = await presignedRes.json();
    if (!presignedRes.ok) {
      throw new Error(presignedData.error || `Failed to get presigned upload URL for ${uploadType} file.`);
    }

    const { uploadUrl, fileKey } = presignedData;

    // 2. Direct PUT upload to Cloudflare R2 with progress tracking
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const percent = Math.round((e.loaded / e.total) * 100);
          setProgress(percent);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setProgress(100);
          resolve(fileKey);
        } else {
          reject(new Error(`Failed to upload ${file.name} to R2 (HTTP ${xhr.status})`));
        }
      };

      xhr.onerror = () => {
        reject(new Error(`Network error while uploading ${file.name} to storage.`));
      };

      xhr.send(file);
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
      setErrorMsg('Raw master file is required for payment gating.');
      return;
    }

    const masterErr = validateFile(masterFile);
    if (masterErr) {
      setErrorMsg(masterErr);
      return;
    }

    if (previewFile) {
      const previewErr = validateFile(previewFile);
      if (previewErr) {
        setErrorMsg(previewErr);
        return;
      }
    }

    setUploading(true);

    try {
      let previewFileKey: string | null = null;

      // Upload Preview file if provided
      if (previewFile) {
        previewFileKey = await uploadFileToR2(previewFile, 'preview', setPreviewProgress);
      }

      // Upload Master file
      const masterFileKey = await uploadFileToR2(masterFile, 'master', setMasterProgress);

      // Create Deliverable row in Supabase
      const createRes = await fetch('/api/deliverables/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          amountInr,
          clientEmail: clientEmail.trim() || undefined,
          previewFileKey,
          masterFileKey,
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
    setPreviewFile(null);
    setMasterFile(null);
    setCreatedSlug(null);
    setErrorMsg(null);
    setPreviewProgress(0);
    setMasterProgress(0);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
      <div className="glass-card w-full max-w-xl rounded-2xl p-6 md:p-8 relative shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Create New Deliverable</h2>
              <p className="text-xs text-gray-400">Lock files behind a Razorpay payment gate</p>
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
                  Share this link with your client. Raw master files are locked until payment is verified.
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
                    className="gradient-btn px-4 py-2 rounded-lg text-xs font-medium text-white shrink-0 flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3">
                <button
                  onClick={handleResetAndClose}
                  className="px-5 py-2.5 rounded-xl bg-gray-800 text-white text-xs font-medium hover:bg-gray-700 transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            /* Form View */
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Title & Amount */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-300 flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Title *</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Website Redesign Master Assets"
                    className="w-full bg-gray-900/90 border border-gray-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-300 flex items-center gap-1">
                    <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Amount (INR) *</span>
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="any"
                    value={amountInr}
                    onChange={(e) => setAmountInr(e.target.value)}
                    placeholder="e.g. 2500"
                    className="w-full bg-gray-900/90 border border-gray-700/60 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-indigo-500 transition-all"
                  />
                </div>
              </div>

              {/* Client Email */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-gray-300 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-purple-400" />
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

              {/* Dual File Upload Section */}
              <div className="space-y-4 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white tracking-wide uppercase">Dual File Upload</span>
                  <span className="text-[11px] text-gray-400 flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3 text-amber-400" />
                    <span>Max 2GB per file</span>
                  </span>
                </div>

                {/* 1. Preview File Upload (Optional) */}
                <div className="p-4 rounded-xl bg-gray-900/60 border border-dashed border-gray-700 hover:border-gray-500 transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-white flex items-center gap-1.5">
                        <Eye className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Preview File (Optional)</span>
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Low-res, watermarked sample, or PDF preview visible on paywall page.
                      </p>
                    </div>

                    <input
                      ref={previewInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) setPreviewFile(e.target.files[0]);
                      }}
                    />

                    <button
                      type="button"
                      onClick={() => previewInputRef.current?.click()}
                      className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-xs font-medium text-gray-200 rounded-lg transition-colors cursor-pointer"
                    >
                      {previewFile ? 'Change File' : 'Select Preview'}
                    </button>
                  </div>

                  {previewFile && (
                    <div className="mt-3 p-2 bg-gray-950/80 rounded-lg border border-gray-800 flex items-center justify-between text-xs">
                      <span className="text-gray-300 truncate max-w-xs">{previewFile.name}</span>
                      <span className="text-gray-500 font-mono">({(previewFile.size / (1024 * 1024)).toFixed(2)} MB)</span>
                    </div>
                  )}

                  {uploading && previewFile && previewProgress > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between text-[10px] text-gray-400">
                        <span>Uploading preview to R2...</span>
                        <span>{previewProgress}%</span>
                      </div>
                      <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-indigo-500 h-1.5 transition-all duration-300" style={{ width: `${previewProgress}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Raw Master File Upload (Required) */}
                <div className="p-4 rounded-xl bg-gray-900/60 border border-dashed border-indigo-500/40 hover:border-indigo-400 transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium text-white flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Raw Master File (Required) *</span>
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Locked original high-res assets stored in private R2 bucket.
                      </p>
                    </div>

                    <input
                      ref={masterInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.[0]) setMasterFile(e.target.files[0]);
                      }}
                    />

                    <button
                      type="button"
                      onClick={() => masterInputRef.current?.click()}
                      className="px-3.5 py-1.5 gradient-btn text-xs font-medium text-white rounded-lg transition-colors cursor-pointer"
                    >
                      {masterFile ? 'Change Master' : 'Select Master'}
                    </button>
                  </div>

                  {masterFile && (
                    <div className="mt-3 p-2 bg-gray-950/80 rounded-lg border border-indigo-500/30 flex items-center justify-between text-xs">
                      <span className="text-indigo-300 font-medium truncate max-w-xs">{masterFile.name}</span>
                      <span className="text-gray-400 font-mono">({(masterFile.size / (1024 * 1024)).toFixed(2)} MB)</span>
                    </div>
                  )}

                  {uploading && masterFile && masterProgress > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between text-[10px] text-gray-400">
                        <span>Uploading raw master to private R2...</span>
                        <span>{masterProgress}%</span>
                      </div>
                      <div className="w-full bg-gray-800 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-emerald-500 h-1.5 transition-all duration-300" style={{ width: `${masterProgress}%` }} />
                      </div>
                    </div>
                  )}
                </div>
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
                  disabled={uploading}
                  className="gradient-btn px-5 py-2.5 rounded-xl text-xs font-semibold text-white flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {uploading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Uploading to R2...</span>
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
