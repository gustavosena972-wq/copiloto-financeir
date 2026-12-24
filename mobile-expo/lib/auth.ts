import { stopNotices } from './bank-source';
import { APP_NAME, LEGAL_VERSION, SUPABASE_KEY, SUPABASE_URL } from './config';
import { setDemo } from './mode';
import { inviteCode } from './invite';
import { setReminders } from './notify';
import { forgetAccount, rememberAccount } from './phone-accounts';
import { watchPromos } from './promo-watch';
import { resetFamilyCache } from './repo-supabase';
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

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Calls the autenticacao-usuario Edge Function (login, signup or recover). */
async function callAuth(body: Record<string, unknown>): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/autenticacao-usuario`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data };
}

async function startSession(session: unknown): Promise<string | null> {
  const { error } = await supabase.auth.setSession(session as { access_token: string; refresh_token: string });
  return error ? 'Não foi possível iniciar a sessão.' : null;
}

/** After login: true when the account has an authenticator app and this session still needs its code. */
export async function needsSecondFactor(): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.currentLevel === 'aal1' && data.nextLevel === 'aal2';
}

export async function signIn(name: string, password: string): Promise<Result<{ recoveryCode?: string; needsMfa: boolean }>> {
  const username = normalizeUsername(name);
  if (username.length < 3) return { ok: false, error: 'Digite um usuário com pelo menos 3 caracteres.' };
  if (password.length < 8) return { ok: false, error: 'A senha precisa ter pelo menos 8 caracteres.' };
  try {
    const { ok, data } = await callAuth({ action: 'login', username, password });
    if (!ok || !data.session) return { ok: false, error: (data.error as string) || 'Não foi possível entrar. Tente novamente.' };
    const problem = await startSession(data.session);
    if (problem) return { ok: false, error: problem };
    setDemo(false);
    resetFamilyCache();
    void rememberAccount(username);
    return { ok: true, recoveryCode: data.recoveryCode as string | undefined, needsMfa: await needsSecondFactor() };
  } catch {
    return { ok: false, error: 'Sem conexão com o servidor. Confira a internet.' };
  }
}

/** Gives a new account its family: joins the one that invited it, or creates its own. An account belongs to only one. */
export async function linkFamily(nome: string, invite: string): Promise<string | null> {
  const code = inviteCode(invite);
  const { error } = code
    ? await supabase.rpc('aceitar_convite', { p_codigo: code })
    : await supabase.rpc('criar_familia', { p_nome: `Família de ${nome.trim().split(/\s+/)[0] || 'casa'}` });
  resetFamilyCache();
  if (!error) return null;
  return error.message || (code ? 'O código não foi aceito.' : 'Não foi possível criar a família.');
}

/**
 * Creates the account, signs in and links the family. The recovery code is shown only once,
 * so it is returned even when the family step fails (`familyError`).
 */
export async function signUp(input: { nome: string; usuario: string; senha: string; convite: string }): Promise<Result<{ recoveryCode: string; familyError: string | null }>> {
  try {
    const { ok, data } = await callAuth({
      action: 'signup', username: input.usuario, password: input.senha, name: input.nome, acceptedTerms: true, acceptedAdult: true,
      legalVersion: LEGAL_VERSION,
    });
    if (!ok || !data.session) return { ok: false, error: (data.error as string) || 'Não foi possível criar a conta.' };
    const problem = await startSession(data.session);
    if (problem) return { ok: false, error: problem };
    setDemo(false);
    resetFamilyCache();
    void rememberAccount(input.usuario);
    const familyError = await linkFamily(input.nome, input.convite).catch(() => 'Sem conexão para concluir esta etapa.');
    return { ok: true, recoveryCode: String(data.recoveryCode ?? ''), familyError };
  } catch {
    return { ok: false, error: 'Sem conexão com o servidor. Confira a internet.' };
  }
}

/** Sets a new password with the recovery code. Returns the new recovery code, which replaces the old one. */
export async function recoverPassword(input: { usuario: string; codigo: string; senha: string }): Promise<Result<{ recoveryCode: string }>> {
  const username = normalizeUsername(input.usuario);
  if (username.length < 3) return { ok: false, error: 'Digite seu usuário.' };
  if (input.codigo.replace(/[^a-f0-9]/gi, '').length !== 24) return { ok: false, error: 'O código de recuperação tem 24 letras e números.' };
  if (input.senha.length < 8) return { ok: false, error: 'A nova senha precisa ter pelo menos 8 caracteres.' };
  try {
    const { ok, data } = await callAuth({ action: 'recover', username, recoveryCode: input.codigo, newPassword: input.senha });
    if (!ok) return { ok: false, error: (data.error as string) || 'Não foi possível redefinir a senha.' };
    return { ok: true, recoveryCode: String(data.recoveryCode ?? '') };
  } catch {
    return { ok: false, error: 'Sem conexão com o servidor. Confira a internet.' };
  }
}

// ---- Two-step verification (TOTP, with an authenticator app) ----

export async function mfaStatus(): Promise<{ enabled: boolean; factorId: string | null }> {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error('Não foi possível ler a verificação em duas etapas.');
  const f = data.totp.find(x => x.status === 'verified');
  return { enabled: !!f, factorId: f?.id ?? null };
}

export async function mfaStart(): Promise<{ factorId: string; qrSvg: string; secret: string }> {
  // Remove a half-finished setup first, so a new QR code can be created.
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.factor_type === 'totp' && f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: APP_NAME });
  if (error || !data) throw new Error('Não foi possível ativar agora. Tente novamente.');
  const raw = data.totp.qr_code;
  const svg = raw.startsWith('data:') ? decodeURIComponent(raw.slice(raw.indexOf(',') + 1)) : raw;
  return { factorId: data.id, qrSvg: svg, secret: data.totp.secret };
}

export async function mfaVerify(factorId: string, code: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\D/g, '') });
  return error ? 'Código inválido ou expirado. Confira o app autenticador.' : null;
}

/** Second step of the login: checks the 6-digit code against the account's authenticator. */
export async function mfaLogin(code: string): Promise<string | null> {
  const { factorId } = await mfaStatus();
  if (!factorId) return null;
  return mfaVerify(factorId, code);
}

export async function mfaDisable(factorId: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  return error ? 'Para desativar, entre de novo usando o código do app autenticador.' : null;
}

/**
 * Ends the session on this device and drops every cached figure. The other phones of the person stay in.
 * With `leaving`, this phone also forgets the user name; switching accounts keeps it.
 */
export async function signOut(clearCache: () => void, leaving?: string | null) {
  if (leaving) { await forgetAccount(leaving); stopNotices(); } // switching accounts keeps them for whoever turned them on
  await setReminders([]).catch(() => undefined); // no bills on the phone of someone who left
  await watchPromos(false).catch(() => undefined);
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  resetFamilyCache();
  setDemo(false);
  clearCache();
}
