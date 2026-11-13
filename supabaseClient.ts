import { createClient } from '@supabase/supabase-js';
import { Capacitor } from '@capacitor/core';
import { logger } from './utils/logger';

// IMPORTANT:
// 1. Go to your Supabase project settings > API.
// 2. Find your Project URL and anon public key.
// 3. Provide them via VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY environment variables.

const supabaseUrl = (import.meta as { env?: { VITE_SUPABASE_URL?: string } }).env?.VITE_SUPABASE_URL;
const supabaseAnonKey = (import.meta as { env?: { VITE_SUPABASE_ANON_KEY?: string } }).env?.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  const errorMessage = 'Supabase environment variables are missing! Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment variables.';
  logger.error(errorMessage, undefined, 'supabaseClient');
  logger.error('Current values', { 
    url: supabaseUrl ? 'set' : 'missing', 
    key: supabaseAnonKey ? 'set' : 'missing' 
  }, 'supabaseClient');
  
  // In both development and production, throw error to prevent silent failures
  // This ensures the issue is caught early
  throw new Error(errorMessage);
}

// Create client with proper error handling
let supabaseInstance: ReturnType<typeof createClient> | null = null;

try {
  supabaseInstance = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      // CRITICAL FIX: Enable detectSessionInUrl for PWA to properly handle OAuth callbacks
      // This works together with our manual handling in useAuth
      detectSessionInUrl: !Capacitor.isNativePlatform(),
      // Native Android uses PKCE with app deep links. Web keeps its existing
      // implicit/hash callback logic and remains completely unchanged.
      flowType: Capacitor.isNativePlatform() ? 'pkce' : 'implicit',
      // Use localStorage for better persistence in PWA
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      // Increase storage key prefix to avoid conflicts
      storageKey: 'sb-todolnik-auth-token',
    }
  });
} catch (error) {
  logger.error('Failed to create Supabase client', error, 'supabaseClient');
  throw new Error('Failed to initialize Supabase client. Please check your configuration.');
}

export const supabase = supabaseInstance!;