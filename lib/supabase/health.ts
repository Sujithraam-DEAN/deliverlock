import dns from 'dns';

const DOWN_TTL_MS = 5 * 60 * 1000; // Re-check after 5 minutes when Supabase is unreachable
const UP_TTL_MS = 30 * 1000; // Cache positive health for 30 seconds
const CHECK_TIMEOUT_MS = 1000;
const FETCH_TIMEOUT_MS = 2500;

let cachedAvailable: boolean | null = null;
let cacheExpiresAt = 0;
let inflightCheck: Promise<boolean> | null = null;

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      key &&
      !url.includes('your-supabase-project') &&
      !key.includes('your-anon-key') &&
      !key.includes('your-service-role-key')
  );
}

export function markSupabaseUnavailable(): void {
  cachedAvailable = false;
  cacheExpiresAt = Date.now() + DOWN_TTL_MS;
}

/**
 * Fast, cached DNS + configuration check so unreachable Supabase projects
 * fail in <= 1s once and 0ms thereafter, rather than blocking every request for 7.5s+.
 */
export async function isSupabaseAvailable(): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    return false;
  }

  const now = Date.now();
  if (cachedAvailable !== null && now < cacheExpiresAt) {
    return cachedAvailable;
  }

  if (inflightCheck) {
    return inflightCheck;
  }

  inflightCheck = (async () => {
    try {
      const hostname = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;
      await Promise.race([
        dns.promises.lookup(hostname),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Supabase DNS lookup timeout')), CHECK_TIMEOUT_MS)
        ),
      ]);
      cachedAvailable = true;
      cacheExpiresAt = Date.now() + UP_TTL_MS;
      return true;
    } catch {
      markSupabaseUnavailable();
      return false;
    } finally {
      inflightCheck = null;
    }
  })();

  return inflightCheck;
}

/**
 * Fetch wrapper with a bounded timeout that trips the offline circuit-breaker
 * on network/DNS errors.
 */
export async function supabaseFetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const timeoutSignal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;

  try {
    return await fetch(input, { ...init, signal });
  } catch (err) {
    markSupabaseUnavailable();
    throw err;
  }
}
