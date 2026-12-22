// Offers the owner registered on the server. The text is public, so no session is needed to read it.
import { SUPABASE_KEY, SUPABASE_URL } from './config.ts';

export type Promo = { id: number; titulo: string; texto: string; inicio: string; fim: string };

/** Valid offers, the one ending first on top. The clock is checked here too, because the answer may be a saved one. */
export const validPromos = (list: Promo[], now = new Date()) => list
  .filter(p => new Date(p.inicio) <= now && now < new Date(p.fim))
  .sort((a, b) => a.fim.localeCompare(b.fim));

/** What to notify: something new, and only at a decent hour. Null when it should stay quiet. */
export function promoToNotify(list: Promo[], seen: number[], now = new Date()): Promo | null {
  if (now.getHours() < 9 || now.getHours() >= 20) return null;
  return validPromos(list, now).find(p => !seen.includes(p.id)) ?? null;
}

/** An empty list when offline or when there is nothing: an offer is never worth an error message. */
export async function fetchPromos(): Promise<Promo[]> {
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/promocoes?select=id,titulo,texto,inicio,fim&order=fim&limit=5`, { headers: { apikey: SUPABASE_KEY } });
    const body: unknown = r.ok ? await r.json() : [];
    return Array.isArray(body) ? validPromos(body as Promo[]) : [];
  } catch { return []; }
}
