// Form validation with Zod. Each schema returns the first message to show.
import { z } from 'zod';

import { parseDate, parseMoney } from './create-rules';

const money = (label: string) =>
  z.string().transform((s, ctx) => {
    const v = parseMoney(s);
    if (!Number.isFinite(v) || v <= 0) {
      ctx.addIssue({ code: 'custom', message: `Informe ${label} maior que zero.` });
      return z.NEVER;
    }
    return v;
  });
const optionalMoney = z.string().transform((s, ctx) => {
  if (!s.trim()) return 0;
  const v = parseMoney(s.replace(/^-/, ''));
  if (!Number.isFinite(v)) { ctx.addIssue({ code: 'custom', message: 'Valor inválido.' }); return z.NEVER; }
  return s.trim().startsWith('-') ? -v : v;
});
const day = z.string().transform((s, ctx) => {
  if (!s.trim()) return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1 || n > 31) { ctx.addIssue({ code: 'custom', message: 'Use um dia de 1 a 31.' }); return z.NEVER; }
  return n;
});
const date = z.string().transform((s, ctx) => {
  const v = parseDate(s);
  if (!v) { ctx.addIssue({ code: 'custom', message: 'Informe uma data válida (dd/mm/aaaa).' }); return z.NEVER; }
  return v;
});
const optionalDate = z.string().transform((s, ctx) => {
  if (!s.trim()) return null;
  const v = parseDate(s);
  if (!v) { ctx.addIssue({ code: 'custom', message: 'Informe uma data válida (dd/mm/aaaa).' }); return z.NEVER; }
  return v;
});
const name = (label: string, max = 60) =>
  z.string().trim().min(1, `Informe ${label}.`).max(max, `${label.charAt(0).toUpperCase() + label.slice(1)} pode ter até ${max} caracteres.`);

export const txSchema = z.object({
  title: name('uma descrição', 160),
  amount: money('um valor'),
  date,
  installments: z.number().int().min(1).max(30, 'Escolha de 1 a 30 parcelas.'),
  note: z.string().trim().max(500, 'A observação pode ter até 500 caracteres.'),
});

export const accountSchema = z.object({
  nome: name('o nome'),
  saldoInicial: optionalMoney,
  limite: optionalMoney,
  diaFechamento: day,
  diaVencimento: day,
});

export const transferSchema = z.object({
  fromId: z.string('Escolha de qual conta o dinheiro sai.'),
  toId: z.string('Escolha para qual conta o dinheiro vai.'),
  amount: money('um valor'),
  date,
  note: z.string().trim().max(500, 'A observação pode ter até 500 caracteres.'),
}).refine(v => v.fromId !== v.toId, { message: 'Escolha duas contas diferentes.', path: ['toId'] });

export const goalSchema = z.object({ nome: name('o nome da meta'), alvo: money('o valor da meta'), prazo: optionalDate });
export const depositSchema = z.object({ valor: money('o valor do aporte') });
export const recurrenceSchema = z.object({
  descricao: name('uma descrição', 160),
  valor: money('um valor'),
  diaMes: z.string().transform((s, ctx) => {
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1 || n > 31) { ctx.addIssue({ code: 'custom', message: 'Use um dia de 1 a 31.' }); return z.NEVER; }
    return n;
  }),
});
export const signupSchema = z.object({
  nome: z.string().trim().min(2, 'Informe seu nome (2 a 80 caracteres).').max(80, 'Informe seu nome (2 a 80 caracteres).'),
  usuario: z.string().regex(/^[a-z0-9._-]{3,24}$/, 'Use de 3 a 24 caracteres: letras, números, ponto, hífen ou underline.'),
  senha: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(128, 'A senha pode ter até 128 caracteres.'),
  confirmar: z.string(),
  termos: z.literal(true, 'Aceite os Termos e a Política de Privacidade.'),
  idade: z.enum(['adulto', 'autorizado'], 'Marque sua idade. Menores de 18 anos precisam da autorização dos pais ou responsável.'),
}).refine(v => v.senha === v.confirmar, { message: 'As senhas não são iguais.', path: ['confirmar'] });

/** Runs a schema and returns either the parsed data or the first error message. */
export function check<S extends z.ZodType>(schema: S, value: z.input<S>): { ok: true; data: z.output<S> } | { ok: false; error: string } {
  const r = schema.safeParse(value);
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0]?.message ?? 'Confira os dados.' };
}
