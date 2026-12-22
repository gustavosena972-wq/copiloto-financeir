import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { sessionCipher } from './session-cipher';
import { sealedStore } from './session-store';

// The browser has no vault.
const storage = Platform.OS !== 'web' ? sealedStore(AsyncStorage, sessionCipher) : typeof window === 'undefined' ? undefined : AsyncStorage;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
