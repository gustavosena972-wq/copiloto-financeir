// Understands what the person answers to the character, spoken or typed, the way people really talk.
// It is one answer to one question, not a conversation. Pure rules, on the phone.
import type { Answer, Item } from './bank-inbox';
import { BANKS } from './banks.ts';

export type Reply = { say: 'sim' | 'nao' | 'pular' | null; answer: Answer | null; /** What it was, in the person's words. */ title: string };

const plain = (s: string) => Array.from(s.normalize('NFC'), c => (c.length > 1 ? ' ' : c.normalize('NFD')[0].toLowerCase()[0] ?? ' ')).join('');
const set = (s: string) => new Set(s.split(' '));

/** Words that only fill the speech. */
const CHAT = 'uai|mano|mana|cara|vei|veio|velho|oxe|oxente|bah|tche|ne|eita|po|poxa|tipo|assim|moco|moca|meu amigo|parceiro|irmao|bicho|rapaz|menina|gente|entao|ah|ahn|hum|eh|olha|bom|ixi|vixe|nossa|viu|visse|sabe|ta ligado|por favor|por gentileza|obrigad[oa]|zelo|amigo|sei la|acho que|so que|opa|na verdade|tipo assim|ai';
const LEAD_CHAT = new RegExp(`^(?:(?:${CHAT})(?=\\s|$)\\s*)+`);
const TAIL_CHAT = new RegExp(`(?:\\s+(?:${CHAT}|so))+$`);

// A yes or a no is a sentence made only of these words, with at least one that says it.
const YES = set('vai resolvi sim s isso certo certinho certinha ok okay claro aham uhum arram beleza blz show fechou fechado demorou bora positivo correto exato exatamente crer perfeito joia otimo firmeza suave tranquilo valeu confirmo confirma confirmado anota anotar anote marca marcar marque salva salvar colocar botar marcado registra registrar coloca bota manda ver paguei pagamos pagou pago paga quitei quitada quitado ja vamo vamos pode foi e era certeza ta bora mesmo bom resolvido');
const YES_FILL = set('la opa sim s pode ai isso mesmo e eh foi era ta esta com certeza por favor ja tudo la pra mim o a que tempo faz muito ontem hoje semana passada mes passado dia ate vai entao assim essa esse aqui ver manda bala bem e da de no certinho bom ser tranquilo eu nos voce ce acabei agora');
const YES_WEAK = set('ver ja ta bom mesmo pra');
const NO = set('nao n errado errada negativo nada nunca nem outro outra diferente');
const NO_FILL = set('claro que disso daquilo opa nao n e eh foi era ta esta tudo isso esse essa ai mesmo a ver nada de jeito nenhum pensar outro outra coisa diferente ainda pode ser bem assim que o um uma ele ela agora paguei recebi pago certo certinho sim la errado negativo');
const SKIP = /\bnao (?:\w+ )?(?:anot\w+|precisa\w*|quero|registr\w+|salv\w+|bot[ae]\w*|coloc\w+|marc\w+|conta|bota)\b|\bnao (?:e|era) (?:pra|para) (?:anotar|marcar|salvar|colocar|registrar)\b|\b(?:esquece|esqueca|ignora|ignorar|ignore|pula|pular|apaga|apagar|apague|descarta|descartar|cancela|cancelar|exclui|joga fora|deixa (?:isso |esse |essa |ele )?(?:pra|para) la|deixa quieto|deixa baixo|larga mao)\b/;

const BUY = /\b(?:compr\w+|gast\w+|paguei|pagou|pagamos)\b/;
const PLACE = '(?:poupanca|caixinha(?! de)|cofrinho|porquinho|reserva|investimentos?|cdb|tesouro|corretora|outr[oa] (?:banco|conta(?! de| da| do))|meu (?:outro )?banco|minha (?:outra |mesma )?conta(?! de| da| do))';
const BANK = `(?:${[...new Set(BANKS.map(b => plain(b.name)).filter(n => !/^(?:next|porto|stone|neon|caixa.*|ourocard)$/.test(n)))].join('|')})`;
const OWN = new RegExp([
  `\\b(?:pass|mand|transfer|tir|jog|lev|mov|coloc|coloq|bot)\\w*\\b.* (?:pro|pra|para|para o|no|na|do|da|de|meu|minha) (?:o |a |meu |minha )?(?:conta (?:do |da |no |na )?)?${BANK}$`,
  `\\b(?:pro|pra|para|para o|do|no) (?:meu|minha)(?: conta)?(?: do| da| no| na)? ${BANK}\\b`,
  `\\b(?:pass|sai|bot|coloc|coloq|jog|mand|transfer|guard|pus|lev|tir|resgat|saq|sac|mov|mud|deposit|troq|vei|vem|apliq)\\w*\\b.*\\b${PLACE}`,
  `\\b(?:da|na|do|no|pra|para|pro|de) (?:a |o |uma |um )?${PLACE}`, '\\bmesma conta\\b', '\\bconta minha\\b', '\\bminha mesmo\\b', '\\bmeu mesmo\\b',
  '\\be meu$', '\\bde um banco (?:pro|para o|pra) outro\\b', '\\bde uma conta (?:pra|para a?) ?outra\\b', '\\bentre (?:as )?(?:minhas )?contas\\b', '\\b(?:meu dinheiro|dinheiro meu|meu proprio dinheiro)\\b',
  '\\beu mesm[oa]\\b', '\\bfui eu\\b', '\\beu (?:mesm[oa] )?que (?:mandei|passei|transferi|botei|coloquei|depositei|joguei)\\b', '\\b(?:pra|para) mim mesm[oa]\\b',
  '^(?:foi |mandei |passei |e |transferi )*(?:pra|para) mim$', '\\b(?:guardei|resgatei|investi|apliquei|saquei)\\b', '\\bmudei de (?:conta|banco)\\b', '\\btroquei de banco\\b',
].join('|'));
const WORK = /\b(?:patrao|patroa|chefe|cliente|empresa|firma|trabalh\w+|servico|salario|freela\w*|bico|diaria|aluguel|trampo|vend\w+|comissao|obra|faxina)\b/;
// Money lent: it goes out and comes back later.
const LENT = /\b(?:me (?:paga|pagar|pagam|devolve|devolver|devolvem|deve|devem|devendo)|fiado|vai(?: ter que)? devolver|vao devolver)\b/;
// Money borrowed: it came in and has to be given back.
const OWED = /\b(?:tenho|vou|preciso|tem|teria|vamos|fiquei)(?: ter)?(?: que| de)? (?:devolver|pagar|dever)\b|\b(?:pra|para) (?:eu )?(?:devolver|pagar)\b|\b(?:devolvo|pago)\b.*\bdepois\b|\bdepois (?:eu )?(?:devolvo|pago)\b|\b(?:fiquei|to|estou|ficando) devendo\b/;
const BACK = /devolv|de volta|\bdevi[ao]\b|\bdevendo\b|\bdividas?\b|\bacert(?:ei|amos|ou)\b.*\b(?:contas?|com|comigo)\b|\bquit\w+/;
const START = new RegExp(`^(?:(?:${CHAT}|sim|isso|nao|e|foi|era|sao|foram|que|eu|nos|nois|a gente|gastei|gastamos|gastou|comprei|comprou|paguei|pagou|pagamos|compramos|gasto|fui|fomos|botei|coloquei|tomei|comi|recebi|ganhei|caiu|entrou|veio|com|no|na|nuns|numa|num|do|da|dos|das|de|em|um|uma|uns|umas|o|a|os|as|pra|para|por|pro|pros|meu|minha|esse|essa|isto|dinheiro|la|ali|pelo|pela|anota|anotar|coloca|como|so|ali)(?=[\\s,]|$)[\\s,]*)+`);

/** Everything small and without the noise; "num é", "né isso" and "nois" said as people say them. */
function clean(low: string): string {
  let s = low.replace(/[^a-z0-9$ ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^ne (?=isso|esse|essa|nao)/, 'nao e ').replace(/\bnum (?=e\b|foi|era|paguei|anot|precis|quer|deu|pag|tem|ta\b|recebi|pod|bot|coloc|salv|registr|marc)/g, 'nao ').replace(/\b(?:nopz?|naum|nops|nem a pau)\b/g, 'nao').replace(/\btava\b/g, 'estava').replace(/\bpa (?=pagar|mim)/g, 'pra ');
  for (let k = 0; k < 2; k++) { const t = s.replace(LEAD_CHAT, '').replace(TAIL_CHAT, '').trim(); if (!t) break; s = t; }
  return s;
}

/** A question of yes or no: "already paid?". When in doubt it is not a yes. */
function paid(s: string): Reply['say'] {
  if (/^ainda$/.test(s)) return 'nao';
  if (/\bnao (?:sei|lembro)\b/.test(s)) return null;
  if (/\b(?:metade|uma parte|um pouco|so parte|parcial\w*)\b/.test(s)) return null;
  if (/\bnao\b.*\b(?:ja (?:paguei|pagamos|foi|ta|esta)|ta pag|esta pag)/.test(s)) return 'sim';
  if (/\bnao esque/.test(s) && /\bpaguei\b/.test(s)) return 'sim';
  if (/\b(?:nao|n|nunca|nem|nada|esqueci|esquec\w+|falta|devendo|sem (?:grana|dinheiro|um tostao)|lis[oa]|quebrad[oa]|amanha|semana que vem|mes que vem|negativo|atrasad[oa]|enrolad[oa])\b|\b(?:vou|vamos|preciso|tenho que|tem que|deixa eu|quero) (?:ver|pagar|quitar)\b|\bdepois (?:eu )?(?:pago|vejo|resolvo)\b|\b(?:eu )?pago (?:depois|dia|quando|segunda|sexta|na)\b|\bquando (?:cair|receber|eu receber)\b/.test(s)) return 'nao';
  if (/\b(?:pagu?ei|pagamos|pagou|pagaram|pag[oa]|quit\w+|sim|isso|ja (?:foi|era)|resolvid[oa]|resolvi|debito automatico|caiu no debito)\b/.test(s)) return 'sim';
  return allOf(s, YES, YES_FILL, YES_WEAK) ? 'sim' : null;
}
function allOf(s: string, core: Set<string>, fill: Set<string>, weak?: Set<string>): boolean {
  const w = s.split(' ');
  return w.every(x => core.has(x) || fill.has(x)) && w.some(x => core.has(x) && !(weak?.has(x) && w.length > 1 && !w.some(y => core.has(y) && !weak.has(y)) && s !== 'ta bom' && s !== 'bom mesmo'));
}

export function readReply(input: string, item: Pick<Item, 'kind'> | null): Reply {
  const text = input.normalize('NFC').replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim().slice(0, 160);
  const low = plain(text);
  const bare = clean(low);
  const out: Reply = { say: null, answer: null, title: '' };
  if (!bare) return out;
  if (!item) return { ...out, say: paid(bare) };
  if (SKIP.test(bare)) return { ...out, say: 'pular' };
  if (/\b(?:nao|errad[oa]|negativo)\b|^(?:n|nada a ver|nada (?:disso|daquilo)|nem|foi outra?(?: coisa)?|e outr[oa](?: coisa)?|outra coisa)\b/.test(bare) && allOf(bare, NO, NO_FILL)) return { ...out, say: 'nao' };
  if (!/\bnao\b|\b(?:pra|para) mim\b/.test(bare.replace(/^(?:sim |pode |anota |salva |coloca |marca )+(?:isso )?(?:ai )?(?:pra|para) mim/, '')) && allOf(bare, YES, YES_FILL, YES_WEAK)) return { ...out, say: 'sim' };
  if (item.kind !== 'entrada' && item.kind !== 'gasto' && item.kind !== 'duvida') return { ...out, say: /^nao\b/.test(bare) ? 'nao' : paid(bare) };
  // "It was not a loan": what it was not does not say what it was.
  const comma = /^\W*(?:nao|n)\s*,/.test(low);
  if ((!comma && /^nao (?:e|foi|era|sou|fui)\b/.test(bare) && !/\b(?:nao|e|foi) .+\b(?:e|foi) (?:o|a|um|uma|meu|minha|do|da|pra|emprest\w*)\b/.test(bare)) || /\bnao (?:me )?(?:emprest|devolv)/.test(bare)) return { ...out, say: 'nao' };
  // "it wasn't X, it was Y": only Y counts
  const but = comma ? null : low.match(/^\W*nao (?:e|foi|era) .+?[\s,]+(?:mas |e sim )?(?:e|foi) (?=(?:o|a|um|uma|meu|minha|do|da|pra|emprest\w*)\b)/);
  if (but) return readReply(text.slice(but[0].length), item);

  const side = item.kind === 'entrada' ? 'in' : item.kind === 'gasto' ? 'out' : /\b(?:recebi|ganhei|salario|entrou|caiu|vend[ia]\w*|freela|me (?:pag|dev|deu|deram|mand|emprest)\w*)\b/.test(bare) ? 'in' : 'out';
  const loan = /emprest/.test(bare);
  if (!loan && !/devolv|\bdevia\b|devendo|divida/.test(bare) && !BUY.test(bare) && OWN.test(bare)) return { ...out, answer: 'meu' };
  if (side === 'in') {
    if (/\bque (?:eu )?(?:tinha |havia )?emprest(?:ei|ado|amos)\b|\b(?:pag|devolv|acert|quit)\w*\b.*\bemprest|\bemprest\w*\b.*\bdevolveu\b/.test(bare) && !OWED.test(bare)) return { ...out, answer: 'devolucao' };
    if (OWED.test(bare)) return { ...out, answer: 'emprestado' };
    if (BACK.test(bare) || (/\bme pag(?:ou|aram)\b/.test(bare) && !WORK.test(bare))) return { ...out, answer: 'devolucao' };
    if (loan) return { ...out, answer: 'emprestado' };
  } else {
    if (LENT.test(bare)) return { ...out, answer: 'emprestei' };
    if (/\b(?:pag|devolv|acert|quit)\w*\b.*\bemprest/.test(bare) || (BACK.test(bare) && !/\bcompr|\bme devolv/.test(bare)) || /\bque (?:ele|ela|eles) (?:tinha |havia )?(?:me )?emprest/.test(bare)) return { ...out, answer: 'paguei' };
    if (loan) return { ...out, answer: item.kind === 'duvida' && /\bme emprest|\bpeguei\b|\bpedi\b|^(?:um )?emprestado/.test(bare) ? 'emprestado' : 'emprestei' };
  }
  return { ...out, answer: side === 'in' ? 'ganho' : 'gasto', title: titleOf(text, low) };
}

function titleOf(text: string, low: string): string {
  let from = low.match(START)?.[0].length ?? 0;
  let to = low.length;
  const tail = low.replace(/[\s,.!?]+$/, '').match(new RegExp(`(?:[\\s,]+(?:${CHAT}|so|que eu fiz|que a gente (?:fez|comprou)|que eu (?:comprei|paguei|vendi)|la|ali|mesmo))+$`));
  if (tail) to = tail.index!;
  // The person said nothing but filler: better no name than a strange one.
  if (from >= to) { from = 0; to = 0; }
  const rest = text.slice(from, to).replace(/^[\s,.:-]+|[\s,.:-]+$/g, '');
  if (rest.length < 2 || /^\d/.test(rest) || /\bme (?:deu|deram|mandou|mandaram|pagou|passou|ajudou)\b/.test(plain(rest))) return '';
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}
