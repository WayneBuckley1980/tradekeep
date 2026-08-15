import { supabase } from '@/lib/supabase';

/**
 * Permanently deletes the signed-in user's account and associated data
 * via the delete-account Edge Function (service role).
 */
export async function requestAccountDeletion(): Promise<void> {
  const { data, error } = await supabase.functions.invoke('delete-account', {
    method: 'POST',
  });

  if (error) {
    throw new Error(error.message || 'Could not delete account.');
  }

  if (data && typeof data === 'object' && 'error' in data && data.error) {
    throw new Error(String(data.error));
  }
}
