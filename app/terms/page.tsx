import { Lock, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export default function TermsPage() {
  return (
    <main className="min-h-screen p-4 md:p-8 bg-[#0b0f17]">
      <div className="max-w-3xl mx-auto space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to home</span>
        </Link>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-3xl font-bold text-white tracking-tight">Terms of Service</h1>
        </div>

        <div className="glass-card rounded-2xl p-6 md:p-8 border border-gray-800 text-gray-300 space-y-6 text-sm leading-relaxed">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">1. Acceptance of Terms</h2>
            <p>
              By accessing or using DeliverLock, you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the service.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">2. Description of Service</h2>
            <p>
              DeliverLock is a payment-gated file delivery platform for freelancers. We provide tools to upload files, create paywalls, and deliver files securely upon successful payment via third-party processors.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">3. User Responsibilities</h2>
            <p>
              You are responsible for the content you upload and for ensuring you have the necessary rights to distribute such content. You agree not to use the service for any illegal or unauthorized purpose.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">4. Payments and Fees</h2>
            <p>
              DeliverLock facilitates payments between freelancers and their clients. We charge a platform fee as specified on our website. Payments are processed through Razorpay. We are not responsible for any issues arising from the payment processor's service.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">5. File Storage and Delivery</h2>
            <p>
              Files are stored on Cloudflare R2. While we strive for high availability, we do not guarantee that the service will be uninterrupted. You should maintain your own backups of all uploaded content.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">6. Termination</h2>
            <p>
              We reserve the right to terminate or suspend your account at our sole discretion, without notice, for conduct that we believe violates these Terms or is harmful to other users of the service.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">7. Limitation of Liability</h2>
            <p>
              In no event shall DeliverLock be liable for any indirect, incidental, special, consequential, or punitive damages, including without limitation, loss of profits, data, use, goodwill, or other intangible losses.
            </p>
          </section>

          <footer className="pt-6 border-t border-gray-800 text-xs text-gray-500">
            Last updated: October 2026
          </footer>
        </div>
      </div>
    </main>
  );
}
