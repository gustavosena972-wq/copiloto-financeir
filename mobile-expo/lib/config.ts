// Public client configuration, the same values the current Android app ships.
// The publishable key is safe to embed: access is enforced by Row Level Security.
export const SUPABASE_URL = 'https://jlufubazlnrelrbsvsal.supabase.co';
export const SUPABASE_KEY = 'sb_publishable__CjlaAIa2w5F_7HhOhJKkA_HeDFWxNS';

/** Public site with the legal texts. */
/** Name shown to people. Ids (package, products, account token) keep the old word on purpose. */
export const APP_NAME = 'Zelo';
export const SITE_URL = 'https://gustavosena972-wq.github.io/copiloto-financeir';
/** Versions shown at sign-up and recorded with the acceptance. Keep in step with termos.html, privacidade.html and the server list. */
export const LEGAL_VERSION = 'termos-v5+privacidade-v4';

/** Support on WhatsApp: country code + area code + number, digits only. Empty hides every "Fale com a gente". */
export const SUPPORT_WHATSAPP: string = '5531999975835';
export const supportUrl = () =>
  SUPPORT_WHATSAPP ? `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(`Oi! Preciso de ajuda com o ${APP_NAME}.`)}` : null;

/** Offers stay off, and out of the settings, until the `promocoes` table exists on the server. See loja/PROMOCOES.md. */
export const OFFERS_READY: boolean = false;
