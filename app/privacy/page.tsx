import { Lock, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

export default function PrivacyPage() {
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
          <h1 className="text-3xl font-bold text-white tracking-tight">Privacy Policy</h1>
        </div>

        <div className="glass-card rounded-2xl p-6 md:p-8 border border-gray-800 text-gray-300 space-y-6 text-sm leading-relaxed">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">1. Information We Collect</h2>
            <p>
              We collect information you provide directly to us when you create an account, upload files, or communicate with us. This may include your email address, name, and payment information processed via Razorpay.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">2. How We Use Your Information</h2>
            <p>
              We use the information we collect to provide, maintain, and improve our services, to process payments, to deliver files to your clients, and to communicate with you about your account.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">3. Data Storage</h2>
            <p>
              We use third-party vendors and hosting partners (such as Supabase and Cloudflare R2) to provide the necessary hardware, software, networking, storage, and related technology required to run our service.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">4. Disclosure of Information</h2>
            <p>
              We do not share your personal information with third parties except as necessary to provide our services (e.g., sharing your email with payment processors or email delivery services) or as required by law.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">5. Security</h2>
            <p>
              We take reasonable measures to protect your personal information from loss, theft, misuse, and unauthorized access. However, no internet transmission is ever fully secure or error-free.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">6. Your Choices</h2>
            <p>
              You can access and update certain information about yourself from within your account settings. You may also request the deletion of your account and associated data by contacting us.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">7. Changes to This Policy</h2>
            <p>
              We may update this Privacy Policy from time to time. We will notify you of any changes by posting the new Privacy Policy on this page.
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
