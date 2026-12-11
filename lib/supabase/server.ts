import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { Database } from './types';
import { isSupabaseAvailable, supabaseFetchWithTimeout } from './health';
import { DEFAULT_USER } from '@/lib/localStore';

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing user sessions.
          }
        },
      },
      global: {
        fetch: supabaseFetchWithTimeout,
      },
    }
  );
}

/**
 * Fast session resolver: skips Supabase network calls in 0ms when no Supabase auth cookie
 * is present or when Supabase is unreachable, returning the default bypass profile.
 */
export async function getAuthenticatedOrBypassUser(): Promise<{
  id: string;
  email: string;
  fullName: string;
  isBypass: boolean;
}> {
  try {
    const cookieStore = await cookies();
    const hasAuthCookie = cookieStore.getAll().some((c) => c.name.startsWith('sb-'));

    if (hasAuthCookie && (await isSupabaseAvailable())) {
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        return {
          id: user.id,
          email: user.email || DEFAULT_USER.email,
          fullName: (user.user_metadata?.full_name as string | undefined) || DEFAULT_USER.full_name,
          isBypass: false,
        };
      }
    }
  } catch {
    // Fallback cleanly to bypass user
  }

  return {
    id: DEFAULT_USER.id,
    email: DEFAULT_USER.email,
    fullName: DEFAULT_USER.full_name,
    isBypass: true,
  };
}
