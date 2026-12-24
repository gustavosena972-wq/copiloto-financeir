// Understands what the person answers to the character, spoken or typed, in their own words.
// It is one answer to one question, not a conversation. Pure rules, on the phone.
import type { Answer, Item } from './bank-inbox';

export type Reply = { say: 'sim' | 'nao' | 'pular' | null; answer: Answer | null; /** What it was, in the person's words. */ title: string };

const plain = (s: string) => Array.from(s.normalize('NFC'), c => (c.length > 1 ? ' ' : c.normalize('NFD')[0].toLowerCase()[0] ?? ' ')).join('');
const YES = /^(?:sim|isso(?: mesmo| ai)?|pode(?: sim| anotar| apagar| marcar| ser)?|ok|okay|certo|certinho|claro|aham|uhum|beleza|blz|confirmo|confirma|correto|exato|com certeza|ta certo|esta certo|anota(?: ai)?|anotar|e isso(?: mesmo)?|e o mesmo|ja(?: foi)?|(?:ja )?(?:paguei|pagamos|recebi|esta pago|ta pago|foi pag[oa])(?: sim| ontem| hoje| ja| essa| tudo)?|s)$/;
const NO = /^(?:nao|nao(?: foi| e| era| paguei| recebi| pode| ainda)(?: isso| o mesmo| ainda)?|ainda nao(?: paguei| recebi)?|errado|esta errado|ta errado|negativo|e outro|foi outro|n)$/;
const SKIP = /\b(?:nao (?:anota|anotar|anote|precisa|quero|registra)|esquece|ignora|ignorar|pula|pular|deixa (?:pra|para) la|deixa quieto)\b/;
const OWN = /\b(?:meu mesmo|minha mesmo|e meu|eu mesm[oa]|(?:pra|para) mim(?: mesm[oa])?|dinheiro meu|meu dinheiro|minha (?:outra )?conta|outra conta minha|entre (?:as )?(?:minhas )?contas|(?:minha|na|pra|para) poupanca|guardei|mudei de (?:conta|banco))\b/;
const START = /^(?:(?:sim|isso|nao|ah|ai|entao|olha|bom|e|eh|foi|era|sao|foram|que|eu|gastei|comprei|paguei|pagamos|compramos|gasto|recebi|ganhei|com|no|na|do|da|de|em|um|uma|uns|umas|o|a|os|as|pra|para|por|pro|meu|minha|esse|essa|isto|dinheiro|la|pelo|pela|anota|anotar|coloca|como)(?=[\s,]|$)[\s,]*)+/;

export function readReply(input: string, item: Pick<Item, 'kind'> | null): Reply {
  const text = input.replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim().slice(0, 160);
  const low = plain(text);
  const bare = low.replace(/[,.!]/g, ' ').replace(/\s+/g, ' ').trim();
  const out: Reply = { say: null, answer: null, title: '' };
  if (!bare) return out;
  if (SKIP.test(bare)) return { ...out, say: 'pular' };
  if (YES.test(bare)) return { ...out, say: 'sim' };
  if (NO.test(bare)) return { ...out, say: 'nao' };
  if (!item) return { ...out, say: /^(?:sim|ja|paguei)\b/.test(bare) && !/\bnao\b/.test(bare) ? 'sim' : /\bnao\b/.test(bare) ? 'nao' : null };

  const side = item.kind === 'entrada' ? 'in' : item.kind === 'gasto' ? 'out' : null;
  if (item.kind !== 'entrada' && item.kind !== 'gasto' && item.kind !== 'duvida') return out;
  if (OWN.test(bare) && !/emprest|devolv/.test(bare)) return { ...out, answer: 'meu' };
  const back = /devolv|de volta|\bdevia\b|\bdevendo\b|\bdivida\b/.test(bare) || /\b(?:pagou|pagando|paguei|quit\w+)\b.*\bemprest/.test(bare) || /\bque (?:eu )?(?:tinha )?emprest\w+/.test(bare) && side === 'in' || /\bme pagou\b/.test(bare);
  if (back) {
    if (side === 'in' || (!side && /\bme (?:devolv|pag)/.test(bare))) return { ...out, answer: 'devolucao' };
    if (side === 'out' || /\bdevolvi\b|\bpaguei\b/.test(bare)) return { ...out, answer: 'paguei' };
  }
  if (/emprest/.test(bare)) return { ...out, answer: side === 'in' ? 'emprestado' : side === 'out' ? 'emprestei' : /\bemprestei\b|\bemprestar\b/.test(bare) ? 'emprestei' : 'emprestado' };

  const lead = low.match(START)?.[0] ?? '';
  const rest = text.slice(lead.length).replace(/^[\s,.:-]+|[\s,.:-]+$/g, '');
  const answer: Answer | null = side === 'in' ? 'ganho' : side === 'out' ? 'gasto'
    : /\b(?:recebi|ganhei|salario|entrou|caiu|vendi|venda|freela|me (?:pagaram|deram|mandaram))\b/.test(bare) ? 'ganho' : /\b(?:gastei|comprei|paguei|gasto|compra|compramos)\b/.test(bare) || rest ? 'gasto' : null;
  return { ...out, answer, title: rest.length > 1 && !/^\d/.test(rest) ? rest.charAt(0).toUpperCase() + rest.slice(1) : '' };
}
