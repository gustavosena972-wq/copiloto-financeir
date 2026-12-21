import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { supabase } from './supabase';

/** Same normalization as the current app (mobile.html: normalizarUsuario). */
export function normalizeUsername(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 24);
}

export type SignInResult = { ok: true; recoveryCode?: string } | { ok: false; error: string };

/**
 * Logs in through the existing autenticacao-usuario Edge Function
 * (username + password), then stores the returned session in Supabase Auth.
 */
export async function signIn(name: string, password: string): Promise<SignInResult> {
  const username = normalizeUsername(name);
  if (username.length < 3) return { ok: false, error: 'Digite um usuário com pelo menos 3 caracteres.' };
  if (password.length < 8) return { ok: false, error: 'A senha precisa ter pelo menos 8 caracteres.' };
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/autenticacao-usuario`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ action: 'login', username, password }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.session) {
      return { ok: false, error: result.error || 'Não foi possível entrar. Tente novamente.' };
    }
    const { error } = await supabase.auth.setSession(result.session);
    if (error) return { ok: false, error: 'Não foi possível iniciar a sessão.' };
    return { ok: true, recoveryCode: result.recoveryCode };
  } catch {
    return { ok: false, error: 'Sem conexão com o servidor. Confira a internet.' };
  }
}

export async function signOut() {
  await supabase.auth.signOut();
}
