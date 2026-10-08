import Link from 'next/link';

export default function PublicFooter() {
  return (
    <footer className="w-full max-w-md mx-auto mt-8 border-t border-gray-800/60 pt-4 flex items-center justify-between text-[11px] text-gray-500">
      <div>
        <span>© {new Date().getFullYear()} DeliverLock. All rights reserved.</span>
      </div>
      <div className="flex gap-4">
        <Link href="/terms" className="hover:text-gray-300 transition-colors">
          Terms
        </Link>
        <Link href="/privacy" className="hover:text-gray-300 transition-colors">
          Privacy
        </Link>
      </div>
    </footer>
  );
}
