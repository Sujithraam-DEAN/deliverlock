import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-card rounded-2xl p-8 border border-gray-700/50 text-center space-y-6 shadow-2xl">
        <div className="w-16 h-16 rounded-3xl bg-gray-800 text-gray-400 border border-gray-700 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-white">Page Not Found</h1>
          <p className="text-sm text-gray-400">
            The link you followed might be broken, or the page has been removed.
          </p>
        </div>
        <Link
          href="/"
          className="inline-block w-full px-5 py-3 rounded-xl bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
        >
          Return to Dashboard
        </Link>
      </div>
    </main>
  );
}
