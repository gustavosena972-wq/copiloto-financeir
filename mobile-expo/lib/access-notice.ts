import type { Access } from './types';

export type AccessNotice = { ended: boolean; title: string; help: string; action: string | null };

const inDays = (n: number) => (n <= 1 ? 'em menos de 1 dia' : `em ${n} dias`);

/** What to tell the person about their access, or null when there is nothing to say. */
export function accessNotice(a: Pick<Access, 'state' | 'until' | 'daysLeft' | 'role' | 'renews'> & { fits?: boolean; memberLimit?: number | null }, now = Date.now()): AccessNotice | null {
  const owner = a.role === 'dono';
  if (a.state === 'ended') {
    if (!owner) return { ended: true, title: 'O acesso da família terminou', help: 'Está tudo guardado. Peça para quem criou a família renovar.', action: null };
    if (a.until) return { ended: true, title: 'Seu plano terminou', help: 'Está tudo guardado. Renove para continuar anotando.', action: 'Renovar meu plano' };
    return { ended: true, title: 'Seus 7 dias grátis terminaram', help: 'Está tudo guardado. Escolha um plano para continuar anotando.', action: 'Ver planos' };
  }
  if (a.fits === false) return { ended: true, title: `O plano da família é para ${a.memberLimit} pessoas`, help: 'Você continua vendo tudo. Para anotar também, peça o plano Família a quem criou a família.', action: null };
  if (a.state === 'trial' && a.daysLeft !== null && a.daysLeft <= 3) {
    return { ended: false, title: `${owner ? 'Seu' : 'O'} teste grátis ${owner ? '' : 'da família '}acaba ${inDays(a.daysLeft)}`, help: owner ? 'Escolha um plano para não parar de anotar.' : 'Quem criou a família escolhe o plano.', action: owner ? 'Ver planos' : null };
  }
  if (a.state === 'paid' && a.until && owner && !a.renews) {
    const left = Math.ceil((new Date(a.until).getTime() - now) / 864e5);
    if (left <= 3) return { ended: false, title: `Seu plano acaba ${inDays(left)}`, help: 'Renove para não parar de anotar.', action: 'Renovar meu plano' };
  }
  return null;
}
