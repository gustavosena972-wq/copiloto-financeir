// What the character knows. It only uses what the person wrote down: it learns what is normal
// for them (past full months), compares this month with it and says what to do, in plain words.
// Everything runs on the phone and is made of rules, so the same data always gives the same answer.
import type { Access, Category, Goal, Tx } from './types';
import { brl, byCategory, cap, effectiveStatus, isoToday, MONTHS, shiftMonth, totals } from './stats.ts';

export type Bill = { title: string; amount: number; date: string; late: boolean };
export type Saving = { categoryId: string; name: string; perMonth: number; over: boolean; text: string; how: string };
/** One line the character says; `go` is where to solve it, when there is something to do. */
export type Tip = { key: string; text: string; go?: { label: string; href: string } };
export type AdvisorInput = { txs: Tx[]; cats: Category[]; goals: Goal[]; access: Pick<Access, 'state' | 'until' | 'daysLeft' | 'role'> | null; today?: string };

const DAY = 864e5;
const money = (v: number) => (Math.abs(v) >= 100 ? brl(Math.round(v)).replace(/,00$/, '') : brl(v));
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sum = (list: Tx[]) => list.reduce((a, t) => a + t.amount, 0);
const daysTo = (iso: string, today: string) => Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY);
export const whenText = (n: number) => (n < 0 ? (n === -1 ? 'venceu ontem' : `venceu há ${-n} dias`) : n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias`);

/** Categories where "spend less" would be bad advice. */
const ESSENTIAL = /saude|farmac|medic|remedi|morad|alugu|habita|condom|financiam|educa|escol|faculd|filh|crianc|bebe|impost|divida|empresti|pensao|seguro/;
const HOW: [RegExp, string][] = [
  [/assinat|stream/, 'Veja qual assinatura você menos usou e cancele. Dá para voltar quando quiser.'],
  [/mercad|feira|padaria/, 'Vá com uma lista pronta e compare o preço por quilo.'],
  [/restaur|lanche|delivery|ifood/, 'Escolha um dia da semana para comer fora e cozinhe nos outros.'],
  [/aliment|comida/, 'Faça uma lista antes do mercado e deixe comer fora para um dia da semana.'],
  [/transp|uber|taxi|combust|gasolin|carro|moto/, 'Junte as saídas no mesmo dia e veja quais corridas dá para trocar por ônibus ou carona.'],
  [/lazer|divers|cinema|bar|festa|viage/, 'Combine um valor para o fim de semana e pare quando chegar nele.'],
  [/roupa|vestu|compra|beleza/, 'Espere dois dias antes de comprar. Se ainda quiser, aí compre.'],
];
const howFor = (name: string) => HOW.find(([re]) => re.test(plain(name)))?.[1] ?? 'Olhe esses gastos um por um e escolha um que você não faria de novo.';

export function advisor(input: AdvisorInput) {
  const today = input.today ?? isoToday();
  const [year, month, day] = today.split('-').map(Number);
  const { cats } = input;
  const txs = input.txs.filter(t => t.kind !== 'transferencia');
  const of = (y: number, m: number) => txs.filter(t => t.year === y && t.month === m);
  const now = of(year, month);
  const t = totals(now);
  const lastDay = new Date(year, month, 0).getDate();
  const daysLeft = lastDay - day + 1;
  const dayOf = (x: Tx) => (x.date ? Number(x.date.slice(8, 10)) : 1);

  // ---- learning: the months before this one that have expenses, up to 5
  const base = Array.from({ length: 5 }, (_, k) => shiftMonth(year, month, -(k + 1)))
    .map(p => ({ ...p, items: of(p.year, p.month) })).filter(p => p.items.some(x => x.kind === 'despesa'));
  const n = base.length;
  const mean = (f: (items: Tx[]) => number) => (n ? base.reduce((a, p) => a + f(p.items), 0) / n : 0);
  const out = (items: Tx[]) => items.filter(x => x.kind === 'despesa');
  const usualIncome = mean(i => totals(i).income);
  const usualSpend = mean(i => totals(i).expenses);
  const usualOf = (categoryId: string) => mean(i => sum(out(i).filter(x => x.categoryId === categoryId)));
  const usualUntilToday = (categoryId: string) => mean(i => sum(out(i).filter(x => x.categoryId === categoryId && dayOf(x) <= day)));
  // What usually still comes after today and nobody wrote down yet.
  const usualRest = mean(i => sum(out(i).filter(x => !x.installment && dayOf(x) > day)));
  const notedRest = sum(out(now).filter(x => !x.installment && !!x.date && x.date > today));
  const toCome = n >= 2 ? Math.max(0, usualRest - notedRest) : 0;
  const forecast = t.balance - toCome;

  // ---- what cannot be forgotten
  const bills = (within: number): Bill[] => txs
    .filter(x => x.kind === 'despesa' && x.status !== 'pago' && x.date && daysTo(x.date, today) <= within)
    .map(x => ({ title: x.title, amount: x.amount, date: x.date!, late: effectiveStatus(x, today) === 'atrasado' }))
    .sort((a, b) => a.date.localeCompare(b.date));
  function accessText(): string | null {
    const a = input.access;
    if (a?.state === 'trial' && a.daysLeft !== null && a.daysLeft <= 3) return a.daysLeft <= 1 ? 'Seus dias grátis acabam em menos de 1 dia.' : `Faltam ${a.daysLeft} dias para acabar seus dias grátis.`;
    if (a?.state === 'paid' && a.until && a.role === 'dono') {
      const left = daysTo(a.until.slice(0, 10), today);
      if (left <= 3) return left <= 0 ? 'Seu plano acaba hoje. Ele não renova sozinho.' : `${left === 1 ? 'Falta 1 dia' : `Faltam ${left} dias`} para acabar seu plano. Ele não renova sozinho.`;
    }
    return null;
  }

  // ---- where it makes sense to spend less
  function savings(): Saving[] {
    const list: Saving[] = [];
    for (const c of cats) {
      if (c.tipo !== 'despesa' || ESSENTIAL.test(plain(c.nome))) continue;
      const mine = out(now).filter(x => x.categoryId === c.id && !x.installment);
      const spent = sum(mine.filter(x => dayOf(x) <= day));
      const usual = usualOf(c.id);
      const expected = usualUntilToday(c.id);
      const over = spent - expected;
      const add = (perMonth: number, text: string, more = false) => list.push({ categoryId: c.id, name: c.nome, perMonth: Math.round(perMonth), over: more, text, how: howFor(c.nome) });
      const small = Math.max(10, t.expenses * 0.01);
      if (n >= 2 && expected > 0 && over > expected * 0.15 && over >= small) {
        add(over, `Em ${c.nome} você já gastou ${money(spent)}. Nesta altura do mês, o seu normal é ${money(expected)}. São ${money(over)} a mais.`, true);
      } else if (/assinat|stream/.test(plain(c.nome)) && mine.length) {
        const total = sum(mine);
        add(total * (mine.length > 1 ? 1 / mine.length : 1), `Suas assinaturas somam ${money(total)} por mês, ou ${money(total * 12)} em um ano.`);
      } else {
        const total = usual || sum(mine);
        const cut = total * 0.1;
        if (cut < small) continue;
        const often = mine.filter(x => x.amount <= t.expenses * 0.03).length;
        add(cut, often >= 5
          ? `Foram ${often} gastos pequenos em ${c.nome}. Juntos, somam ${money(sum(mine.filter(x => x.amount <= t.expenses * 0.03)))}.`
          : `Você gasta perto de ${money(total)} por mês em ${c.nome}. Cortando um pouquinho, 10%, sobram ${money(cut)} todo mês.`);
      }
    }
    return list.sort((a, b) => Number(b.over) - Number(a.over) || b.perMonth - a.perMonth);
  }

  const goal = input.goals.filter(g => g.atual < g.alvo).sort((a, b) => (a.prazo ?? '9').localeCompare(b.prazo ?? '9'))[0];
  function goalText(): string | null {
    if (!goal?.prazo) return null;
    const left = goal.alvo - goal.atual;
    const [gy, gm] = goal.prazo.split('-').map(Number);
    const need = left / Math.max(1, (gy - year) * 12 + (gm - month));
    const spare = n ? usualIncome - usualSpend : t.balance;
    const ask = `Para ${goal.nome}, guarde ${money(need)} por mês até ${MONTHS[gm - 1]} de ${gy}.`;
    return spare >= need ? `${ask} Costumam sobrar ${money(spare)}, então dá!` : `${ask} Hoje costuma sobrar menos que isso. Vale esticar o prazo.`;
  }

  /** What the character says, most useful first. */
  function tips(): Tip[] {
    const list: Tip[] = [];
    const access = accessText();
    if (access) list.push({ key: 'acesso', text: access, go: { label: 'Ver planos', href: '/planos' } });
    const toBills = { label: 'Ver contas a pagar', href: '/lancamentos?ver=apagar' };
    const soon = bills(3);
    const late = soon.filter(b => b.late);
    if (late.length) list.push({ key: 'atrasado', text: late.length === 1 ? `${late[0].title} ${whenText(daysTo(late[0].date, today))}. Já pagou?` : `Tem ${late.length} contas que passaram do dia. Já pagou?`, go: toBills });
    const next = soon.filter(b => !b.late);
    if (next.length) list.push({ key: 'vence', text: next.length === 1 ? `${next[0].title} ${whenText(daysTo(next[0].date, today))}: ${brl(next[0].amount)}.` : `${next.length} contas vencem até daqui a 3 dias. Juntas, somam ${brl(next.reduce((a, b) => a + b.amount, 0))}.`, go: toBills });

    const last = shiftMonth(year, month, -1);
    const ended = of(last.year, last.month);
    if (day <= 7 && ended.length) {
      const e = totals(ended);
      const name = MONTHS[last.month - 1];
      list.push({ key: 'fechou', text: `${cap(name)} fechou: entrou ${money(e.income)} e saiu ${money(e.expenses)}. ${e.balance >= 0 ? `Sobrou ${money(e.balance)}!` : `Faltou ${money(-e.balance)}. Neste mês a gente melhora.`}`, go: { label: 'Ver relatório', href: '/relatorios' } });
    }

    if (now.length && t.income) {
      // Without two past months there is no "usual" yet: it only does the sum, and says so.
      const knows = n >= 2;
      if (forecast < 0) list.push({ key: 'fim', text: `Cuidado: nesse ritmo, vão faltar ${money(-forecast)} no fim do mês. Segure o que não for necessário.` });
      else if (!knows) list.push({ key: 'fim', text: `Pelo que você anotou, sobram ${money(forecast)}. Ainda estou aprendendo seu jeito: anote as contas que faltam para eu acertar mais.` });
      else if (forecast < t.income * 0.1) list.push({ key: 'fim', text: `O mês fecha apertado: devem sobrar só ${money(forecast)}.` });
      else list.push({ key: 'fim', text: `O mês vai bem: devem sobrar ${money(forecast)}${toCome > 0 ? ', já contando o que você costuma gastar' : ''}.` });
      if (forecast > 0) list.push({ key: 'dia', text: daysLeft === 1 ? `Para hoje, dá para gastar até ${money(forecast)} sem apertar.` : `Para não apertar, gaste até ${money(forecast / daysLeft)} por dia até o dia ${lastDay}.` });
    } else if (now.length) list.push({ key: 'entrada', text: 'Não vi nenhuma entrada neste mês. Já recebeu? Anote, para a conta ficar certa.', go: { label: 'Anotar entrada', href: '/transacao?tipo=receita' } });

    for (const s of savings().slice(0, 2)) {
      list.push({ key: `gasto-${s.categoryId}`, text: s.text });
      list.push({ key: `como-${s.categoryId}`, text: `${s.how}${s.perMonth >= 10 ? ` Em um ano, são ${money(s.perMonth * 12)} a mais no bolso.` : ''}` });
    }
    const none = sum(out(now).filter(x => !x.categoryId));
    if (none > t.expenses * 0.3 && none > 0) list.push({ key: 'categoria', text: `${money(none)} dos seus gastos estão sem categoria. Com ela, eu mostro onde economizar.`, go: { label: 'Ver meus gastos', href: '/lancamentos' } });
    const g = goalText();
    if (g && goal) list.push({ key: 'meta', text: g, go: { label: 'Abrir a meta', href: `/meta?id=${goal.id}` } });
    const top = byCategory(now, cats, 1)[0];
    if (top?.id) list.push({ key: 'maior', text: `Seu maior gasto do mês é ${top.name}: ${money(top.amount)}.${n >= 2 && usualOf(top.id) > 0 ? ` O seu normal é ${money(usualOf(top.id))}.` : ''}` });
    if (!list.length) list.push({ key: 'nada', text: 'Anote o que entra e o que sai. Com isso eu te mostro como vai o mês.' });
    return list;
  }

  return { tips, bills, savings, forecast };
}
