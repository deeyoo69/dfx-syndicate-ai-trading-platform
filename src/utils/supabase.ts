import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn("Supabase credentials missing. Please add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.");
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export async function ensureUserProfile(user: any) {
  const fallbackProfile = {
    id: user.id,
    email: user.email ?? '',
    username: user.user_metadata?.username ?? user.user_metadata?.name ?? null,
    status: 'pending_broker',
  };

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (data) return data;

  if (error) {
    console.warn('Profile lookup failed; using pending profile fallback:', error.message);
  }

  const { data: upserted, error: upsertError } = await supabase
    .from('profiles')
    .upsert(fallbackProfile, { onConflict: 'id' })
    .select('*')
    .maybeSingle();

  if (upsertError) {
    console.warn('Profile upsert failed; using pending profile fallback:', upsertError.message);
  }

  return upserted ?? fallbackProfile;
}
