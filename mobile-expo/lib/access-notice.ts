import type { Access } from './types';

export type AccessNotice = { ended: boolean; title: string; help: string; action: string | null };

const inDays = (n: number) => (n <= 1 ? 'em menos de 1 dia' : `em ${n} dias`);

/** What to tell the person about their access, or null when there is nothing to say. */
export function accessNotice(a: Pick<Access, 'state' | 'until' | 'daysLeft' | 'role'>, now = Date.now()): AccessNotice | null {
  const owner = a.role === 'dono';
  if (a.state === 'ended') {
    if (!owner) return { ended: true, title: 'O acesso da família terminou', help: 'Está tudo guardado. Peça para quem criou a família renovar.', action: null };
    if (a.until) return { ended: true, title: 'Seu plano terminou', help: 'Está tudo guardado. Renove para continuar anotando.', action: 'Renovar meu plano' };
    return { ended: true, title: 'Seus 7 dias grátis terminaram', help: 'Está tudo guardado. Escolha um plano para continuar anotando.', action: 'Ver planos' };
  }
  if (a.state === 'trial' && a.daysLeft !== null && a.daysLeft <= 3) {
    return { ended: false, title: `Seu teste grátis acaba ${inDays(a.daysLeft)}`, help: 'Escolha um plano para não parar de anotar.', action: 'Ver planos' };
  }
  if (a.state === 'paid' && a.until && owner) {
    const left = Math.ceil((new Date(a.until).getTime() - now) / 864e5);
    if (left <= 3) return { ended: false, title: `Seu plano acaba ${inDays(left)}`, help: 'Ele não renova sozinho. Renove para não parar de anotar.', action: 'Renovar meu plano' };
  }
  return null;
}
