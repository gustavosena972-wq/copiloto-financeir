// Turns a sentence ("mercado 50 ontem no nubank"), typed or spoken, or a notice pasted from the bank,
// into an entry. It learns from what the person already wrote down. Everything runs on the phone.
import type { Account, Category, Tx } from './types';

export type Note = {
  kind: 'receita' | 'despesa' | null; amount: number | null; title: string; date: string | null;
  status: 'pago' | 'pendente' | null; installments: number; categoryId: string | null; accountId: string | null;
};
export type NoteContext = { cats: Category[]; accounts: Pick<Account, 'id' | 'nome' | 'tipo' | 'ativa'>[]; history: Tx[]; today: string };

/** Lower case without accents, keeping the length, so a position found here is the same in the original. */
const plain = (s: string) => Array.from(s, c => (c.length > 1 ? ' ' : c.normalize('NFD')[0].toLowerCase()[0] ?? ' ')).join('');
const key = (s: string) => plain(s.normalize('NFC')).replace(/[^a-z0-9]+/g, ' ').trim();
const pad = (n: number) => String(n).padStart(2, '0');

// ---- numbers said in words, only next to "reais"
const WORDS: Record<string, number> = {
  um: 1, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15,
  dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};
const WORD = `(?:${[...Object.keys(WORDS), 'mil'].join('|')})`;
function wordsToNumber(s: string): number {
  let total = 0; let part = 0;
  for (const w of s.split(/\s+/)) { if (w === 'mil') { total += (part || 1) * 1000; part = 0; } else part += WORDS[w] ?? 0; }
  return total + part;
}
// ---- how people say money
const UNIT = '(?:reais|real|contos?|pilas?|mangos?|pratas?|dinheiros?|merreis)';
const NICK: [RegExp, string][] = [[/\bdez(?:ao|inho|inha)\b/, '10'], [/\bvint(?:ao|inho|inha)\b/, '20'], [/\btrint(?:ao|inha)\b/, '30'], [/\bquarent(?:ao|inha)\b/, '40'], [/\bcinquent(?:ao|inha)\b/, '50'], [/\b(?:cenz(?:ao|inho)|centao)\b/, '100'], [/\bduzentao\b/, '200'], [/\bquinhentao\b/, '500']];
const CHAT = 'uai|mano|mana|cara|vei|velho|oxe|oxente|bah|tche|ne|eita|po|poxa|tipo assim|tipo|entao|ah|ahn|hum|olha|ixi|vixe|nossa|viu|visse|ta ligado|ta bom|ta|por favor|zelo|ai|la|ali';
const NUM = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
function toNumber(s: string): number {
  const t = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s;
  return Math.round(Number(t) * 100) / 100;
}

// ---- what each word usually is; the category is the first of the family's that matches
const MEANS: [RegExp, RegExp[]][] = [
  [/mercado livre|shopee|shein|amazon|magalu|aliexpress|roupa|sapato|tenis|camis[ae]|calca|vestido|presente|loja|iphone|^celular$|celular novo|notebook|geladeira|fogao|sofa|televis|eletro/, [/roupa|vestu/, /compra/]],
  [/super ?mercado|mercad|feira|padaria|acougue|hortifruti|atacad|assai|carrefour|\bpao\b|\bpaes\b|leite|\bcarne|fruta|verdura|\bagua mineral/, [/super ?mercad|^mercad|feira/, /aliment|comida/, /mercad/]],
  [/restaurante|almoc|jant|lanch|rango|pastel|caldo|refri|breja|pizza|ifood|hamburg|cafe|sorvet|acai|marmit|delivery|rappi|esfiha|sushi|churrasc/, [/restaur|lanch/, /aliment|comida/]],
  [/gasolina|combustivel|etanol|diesel|\bposto\b/, [/combust|gasolin/, /transp|carro/]],
  [/onibus|metro|trem|bilhete unico/, [/transporte publico/, /transp/]],
  [/uber|taxi|\b99 ?(?:pop|app|taxi)|passagem|estacionamento|seguro do carro|seguro da moto|ipva|licenciamento|pedagio|oficina|pneu|mecanico|transporte/, [/^transporte$/, /transp|carro/]],
  [/farmacia|remedio|drogaria|drogasil/, [/farmac|remed/, /saude/]],
  [/plano de saude|convenio/, [/plano de saude/, /saude/]],
  [/medico|dentista|consulta|exame|psicolog|terapia|academia/, [/^saude$/, /saude/]],
  [/aluguel|financiamento da casa/, [/alugu/, /morad|casa/]], [/condominio|iptu/, [/condom/, /morad|casa/]],
  [/\bluz\b|energia|enel|cemig|copel|\blight\b/, [/luz|energia/, /contas basicas/, /morad|casa/]], [/\bagua\b|sabesp|copasa|saneamento/, [/^agua/, /contas basicas/, /morad|casa/]],
  [/internet|(?:conta|plano|recarga)(?: d[eo])? celular|recarga|telefone|wi ?fi/, [/internet|telef/, /contas basicas/, /morad|casa/]], [/\bgas\b|botijao/, [/^gas$/, /contas basicas/, /morad|casa/]],
  [/netflix|spotify|prime video|disney|\bhbo\b|globoplay|youtube|stream|assinatura/, [/stream/, /assinat/, /lazer/]],
  [/viagem|hotel|airbnb|hospedagem/, [/viage/, /lazer/]], [/cinema|\bbar\b|show|festa|cerveja|balada|jogo|passeio/, [/lazer|divers/]],
  [/escola|faculdade|curso|livro|material escolar|creche/, [/educa|escol|curso/]], [/racao|veterinari|pet ?shop|cachorro|gato/, [/pet|cachorr|animal/]],
  [/fatura/, [/cartao/]], [/divida|emprestimo|acordo|serasa/, [/divida|emprest/]],
];
const MEANS_IN: [RegExp, RegExp[]][] = [[/salario|pagamento da empresa|holerite|adiantamento|decimo terceiro/, [/salar/]], [/freela|\bbico|trampo|extra|venda|vendi|servico|diaria/, [/extra|freela|trabalh/, /salar/]]];

/** The most used value among the entries, the recent ones weighing a little more. */
function favourite(list: Tx[], of: (t: Tx) => string | null): string | null {
  const score = new Map<string, number>();
  list.forEach((t, k) => { const v = of(t); if (v) score.set(v, (score.get(v) ?? 0) + 1 + k / (list.length * 2)); });
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
const COMMON = new Set(['conta', 'compra', 'cartao', 'loja', 'casa', 'pagamento', 'pago', 'para', 'novo', 'nova', 'mensal', 'banco', 'pix', 'enviado', 'recebido']);

/** Category and account for a name: first what the person did before, then what the word usually means. */
export function learn(title: string, kind: 'receita' | 'despesa' | null, ctx: Pick<NoteContext, 'cats' | 'history'>): { kind: 'receita' | 'despesa' | null; categoryId: string | null; accountId: string | null } {
  const name = key(title);
  if (name.length < 2) return { kind, categoryId: null, accountId: null };
  const catKind = new Map(ctx.cats.map(c => [c.id, c.tipo]));
  const past = ctx.history.filter(t => t.kind !== 'transferencia' && (!kind || t.kind === kind)).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  const same = past.filter(t => key(t.title) === name);
  const words = name.split(' ').filter(w => w.length > 3 && !COMMON.has(w));
  const close = same.length ? same : past.filter(t => { const w = new Set(key(t.title).split(' ')); return words.some(x => w.has(x)); });
  const side = kind ?? (same.length ? favourite(same, t => t.kind) as 'receita' | 'despesa' : null);
  const learned = favourite(close.filter(t => !side || t.kind === side), t => (t.categoryId && catKind.get(t.categoryId) === t.kind ? t.categoryId : null));
  const accountId = favourite(same, t => t.accountId);
  if (learned) return { kind: side ?? catKind.get(learned)!, categoryId: learned, accountId };

  const find = (rules: [RegExp, RegExp[]][], tipo: 'receita' | 'despesa') => {
    const mine = ctx.cats.filter(c => c.tipo === tipo).map(c => ({ id: c.id, name: key(c.nome) }));
    const said = mine.find(c => c.name.length > 2 && ` ${name} `.includes(` ${c.name} `));
    if (said) return said.id;
    const rule = rules.find(([re]) => re.test(name));
    for (const re of rule?.[1] ?? []) { const c = mine.find(x => re.test(x.name)); if (c) return c.id; }
    return rule ? '' : null; // '' means: I know what it is, but there is no category for it
  };
  if (side !== 'receita') { const c = find(MEANS, 'despesa'); if (c !== null) return { kind: 'despesa', categoryId: c || null, accountId }; }
  if (side !== 'despesa') { const c = find(MEANS_IN, 'receita'); if (c !== null) return { kind: 'receita', categoryId: c || null, accountId }; }
  return { kind: side, categoryId: null, accountId };
}

const MONTH = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const DAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const FILLER = new RegExp(`^(?:(?:${CHAT}|eu|nois|nos|a gente|torrei|larguei|bati|deixei|botei|coloquei|gastou|pagou|comprou|peguei|tomei|comi|dei|deixa|doei|teve|tive|preciso|bastante|muito|foi|fui|la|fiz|me pagaram|me pagou|me deu|me deram|caiu|veio|hoje|gastei|gasto|gastamos|paguei|pagamos|pagar|comprei|compramos|compra(?! d[oa] (?:mes|semana))|foi|foram|recebi|recebemos|receber|ganhei|entrou|caiu|anota|anotar|coloca|um|uma|uns|umas|o|a|os|as|no|na|nos|nas|do|da|dos|das|de|em|com|por|pra|pro|para|ao|e|eu|reais|real|conto|contos|pelo|pela|tenho|que|vou|transferi|mandei|meu|minha|deu|custou|valor|esse mes)(?=[\\s,]|$)[\\s,]*)+`);
const TAIL = new RegExp(`(?:[\\s,]+(?:${CHAT}|no|na|do|da|de|em|com|por|pra mim|pra gente|pra|pro|para|ao|e|o|a|eu|foi|deu|deram|custou|valor|reais|dia|pelo|pela|veio|gastei|paguei|coloquei|botei|ganhei|recebi|ficou|saiu|me|esse mes|este mes|e a conta|ate|so))+$`);

// A sentence comes in parts: what it was, when, how much, "I want to save it"... in any order.
const THING = '(?:gasto|despesa|compra|entrada|receita|ganho|lancamento|pagamento|valor|isso)';
const ASK = new RegExp(String.raw`\b(?:eu )?(?:(?:quero|queria|gostaria de|preciso|vou|pode|poderia|pra|para|da pra) (?:que voce )?)?(?:salvar?|salve|anotar?|anote|registrar?|registre|adicionar?|adicione|lancar|lance|guardar|guarde)\b(?: ai\b)?(?: (?:pra|para) mim\b)?(?: (?:esse|essa|este|esta|um|uma|o|a|como|meu|minha|mais um|mais uma)\b)*(?: ${THING}\b)?(?: por favor\b)?`);
const CLAUSE = String.raw`\b(?:e )?(?:foi|foram|custou|custaram|deu|saiu|ficou|parcel\w+|divid\w+|paguei|pagamos|gastei|gastamos|comprei|compramos|coloquei|recebi|ganhei|quero|que eu)\b`;
const BREAK = new RegExp(String.raw`[,.;:!?]+|${CLAUSE}|\s{3,}(?!\s|(?:no|na|nos|nas|do|da|dos|das|de|com|em|pro|pra|para|ao|pelo|pela)\b)`, 'g');

/** Names of groups, that nobody uses as the name of one thing: "Supermercado Dia" is a shop, "Moradia Dia" is not. */
const GROUP = /^(?:moradia|habitacao|alimentacao|transportes?|saude|lazer|educacao|compras|assinaturas|vestuario|outros|renda extra)$/;

function named(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim();
  // Banks shout; people do not.
  const calm = t.length > 3 && t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(\S)(?=\S{2})/g, (_, a: string, b: string) => a + b.toUpperCase()) : t;
  return (calm.charAt(0).toUpperCase() + calm.slice(1)).slice(0, 160);
}

/** "cinquentão" is 50 and "2 e meio" is 2,50. */
function easy(s: string): string {
  let t = s;
  for (const [re, n] of NICK) { const m = plain(t).match(re); if (m?.index !== undefined && plain(t).length === t.length) t = `${t.slice(0, m.index)}${n} reais${t.slice(m.index + m[0].length).replace(/^ (?:reais|conto)\b/, '')}`; }
  const seq = `${WORD}(?:(?: e | )${WORD})*`;
  const coins = plain(t).match(new RegExp(String.raw`\b(${seq}|\d[\d.]*) reais e (${seq}|\d{1,2}) centavos?\b`));
  if (coins?.index !== undefined && plain(t).length === t.length) {
    const n = (x: string) => (/^\d/.test(x) ? Number(x.replace(/\./g, '')) : wordsToNumber(x));
    if (n(coins[2]) < 100) t = `${t.slice(0, coins.index)}${n(coins[1])},${pad(n(coins[2]))} reais${t.slice(coins.index + coins[0].length)}`;
  }
  const half = plain(t).match(new RegExp(String.raw`\b(\d+|${WORD})(?: reais| real)? e meio\b(?! dia)`));
  if (half?.index !== undefined && plain(t).length === t.length) t = `${t.slice(0, half.index)}${WORDS[half[1]] ?? half[1]},50 reais${t.slice(half.index + half[0].length).replace(/^ reais\b/, '')}`;
  return t;
}

export function readNote(input: string, ctx: NoteContext): Note {
  let text = easy(input.normalize('NFC').replace(/\s+/g, ' ').slice(0, 400));
  let low = plain(text);
  if (low.length !== text.length) { text = text.replace(/[\ud800-\udfff]/g, ' '); low = plain(text); }
  const take = (re: RegExp): RegExpMatchArray | null => {
    const m = low.match(re);
    if (m?.index === undefined) return null;
    const cut = (s: string) => s.slice(0, m.index) + ' '.repeat(m[0].length) + s.slice(m.index! + m[0].length);
    text = cut(text); low = cut(low);
    return m;
  };
  const has = (re: RegExp) => re.test(low);
  const note: Note = { kind: null, amount: null, title: '', date: null, status: null, installments: 1, categoryId: null, accountId: null };
  const [ty, tm, td] = ctx.today.split('-').map(Number);
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const shift = (n: number) => iso(new Date(ty, tm - 1, td + n));

  // A notice from the bank has its own way of saying who was paid.
  const bank = /compra (?:aprovada|realizada|no|efetuada|de r\$|com)|pix (?:enviado|recebido|realizado|de r\$)|transferencia (?:enviada|recebida|de r\$)|voce (?:recebeu|pagou|enviou|transferiu)|debito aprovado|cartao final/.test(low) && /r\$ ?\d/.test(low);
  let who = '';
  if (bank) {
    const m = low.match(/(?:r\$ ?[\d.,]*\d)[^a-z0-9]*(?:foi )?(?:aprovada |realizada |enviado |recebido )?(?:em|no estabelecimento|na loja|para|de|a|no|na) (?!\d)(.+?)(?= (?:dia|em|as|no dia|no cartao|com o|para o|por|foi|na conta|via|aprovada) | com pix|\. |[;,!]|\.$|$| \d{2}\/\d{2}| as \d| - )/);
    if (m?.index !== undefined) { const at = m.index + m[0].length - m[1].length; who = text.slice(at, at + m[1].length).replace(/\*/g, ' ').replace(/^(?:estabelecimento|loja) /i, ''); }
  }

  if (has(/\b(?:recebi|recebemos|ganhei|ganhamos|vendi|entrou|caiu|recebeu|receber|recebid[oa]|me (?:deu|deram|pagou|pagaram|mandou|mandaram|devolveu|devolveram))\b/)) note.kind = 'receita';
  else if (has(/\b(?:gastei|gastou|gastamos|torrei|larguei|bati|deixei|botei|coloquei|almocei|jantei|comi|tomei|rachei|morri|comprou|paguei|pagamos|comprei|compramos|pagar|gasto|despesa|compra|pagou|enviad[oa]|enviou|transferiu|transferi|emprestei|doei|dei|mandei|vence|debito|pix (?:pra|pro|para))\b/)) note.kind = 'despesa';
  if (has(/\b(?:a pagar|vou pagar|tenho que pagar|preciso pagar|para pagar|pra pagar|vence|a receber|vou receber|para receber|pra receber|ainda nao (?:paguei|recebi)|nao (?:paguei|recebi))\b/)) note.status = 'pendente';
  take(/\bainda nao (?:paguei|recebi)\b|\bnao (?:paguei|recebi)\b|\b(?:para|pra|a) (?:pagar|receber)\b|\bvence(?: em| no)?\b/);

  take(/\b(?:todo|cada|por) mes\b/);

  // ---- when
  if (bank) { take(/\b(?:as )?\d{1,2}(?::|h)\d{2}(?::\d{2})?\b/); take(/\bfinal \d{3,4}\b/); }
  const full = take(/\b(?:no dia |dia |em )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/);
  const spoken = full ? null : take(/\b(?:no )?(?:dia |em )?(\d{1,2}|primeiro) de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/);
  if (full) {
    const [d, m] = [Number(full[1]), Number(full[2])];
    const at = (y: number) => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === d ? iso(x) : null; };
    if (full[3]) note.date = at(Number(full[3].length === 2 ? `20${full[3]}` : full[3]));
    else { note.date = at(ty); if (note.date && note.date > ctx.today && note.status !== 'pendente') note.date = at(ty - 1); }
  } else if (spoken) {
    const [d, m] = [Number(spoken[1]) || 1, MONTH.indexOf(spoken[2].slice(0, 3))];
    const at = (y: number) => { const x = new Date(y, m, d); return x.getMonth() === m ? iso(x) : null; };
    note.date = at(ty);
    if (note.date && note.date > ctx.today && note.status !== 'pendente') note.date = at(ty - 1);
  } else if (take(/\banteontem\b|\bantes de ontem\b/)) note.date = shift(-2);
  else if (take(/\bontem\b/)) note.date = shift(-1);
  else if (take(/\bdepois de amanha\b/)) note.date = shift(2);
  else if (take(/\bamanha\b/)) note.date = shift(1);
  else if (take(/\bhoje\b/)) note.date = ctx.today;
  else {
    const day = take(/\b(?:no )?dia (0?[1-9]|[12]\d|3[01]|primeiro)\b/);
    if (day) {
      const d = Number(day[1]) || 1; const later = note.status === 'pendente';
      const back = d <= td ? 0 : -1;
      const x = new Date(ty, tm - 1 + (later ? (d >= td ? 0 : 1) : back), d);
      if (d >= 1 && x.getDate() === d) note.date = iso(x);
    } else {
      const w = take(/\b(?:na |no |nesta |esta )?(?:ultim[ao] )?(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?(?: passad[ao])?\b(?! parcela\b| via\b)/);
      if (w) { const gap = (new Date(ty, tm - 1, td).getDay() - DAYS.indexOf(w[1]) + 7) % 7; note.date = note.status === 'pendente' ? shift((7 - gap) % 7) : shift(-gap); }
    }
  }
  if (note.date && note.date > ctx.today) note.status = 'pendente';

  // ---- how much, and in how many times
  const said = take(/\b(?:parcelad[ao] )?(?:em )?(duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze) (?:vezes|parcelas)\b(?! de\b)/);
  const each = take(new RegExp(String.raw`\b(\d{1,2}) ?(?:x|vez(?:es)?|parcelas?) de (?:r\$ ?)?(${NUM})(?: reais)?(?![\d])`));
  const times = each ?? take(/\b(?:parcelad[ao] )?(?:em )?(\d{1,2}) ?(?:x\b|vezes\b|parcelas?\b)(?: sem juros)?/) ?? take(/\b(?:parcel(?:ei|ado|ada|amos)|dividi|dividido) (?:em|por) (\d{1,2})\b(?! ?(?:reais|r\$)|[.,]\d)/);
  if (said) note.installments = said[1] === 'duas' ? 2 : WORDS[said[1]];
  else if (times) note.installments = Math.min(30, Math.max(1, Number(times[1])));
  if (each) {
    note.amount = Math.round(toNumber(each[2]) * note.installments * 100) / 100;
    take(new RegExp(String.raw`(?:r\$ ?)?(?<![\w.,])(?:${NUM}) ?${UNIT}\b|r\$ ?(?:${NUM})`)); // the total, said as well
  }
  else {
    const cents = take(new RegExp(String.raw`(?:r\$ ?)?\b(\d+)(?: reais)? e (\d{2}(?: centavos)?|\d centavos)(?!\w)`));
    const mil = cents ? null : take(/(?:r\$ ?)?\b(\d{1,3}(?:,\d{1,2})?) mil(?: e (\d{1,3}))?(?: reais)?\b/);
    const word = cents || mil ? null : take(new RegExp(String.raw`\b(${WORD}(?:(?: e | )${WORD})*)${''} ${UNIT}\b`));
    if (cents) note.amount = Number(cents[1]) + parseInt(cents[2], 10) / 100;
    else if (mil) note.amount = Math.round(toNumber(mil[1]) * 1000) + Number(mil[2] ?? 0);
    else if (word) note.amount = wordsToNumber(word[1]);
    else {
      const n = take(new RegExp(String.raw`r\$ ?(${NUM})(?: ?${UNIT}\b)?(?!\d)`)) ?? take(new RegExp(String.raw`(?<![\w.,])(${NUM}) ?${UNIT}\b`))
        ?? take(new RegExp(String.raw`(?<![\w.,])(${NUM})(?![\w]|[.,]\d)(?!.*(?<![\w.,])\d)`)); // the last loose number: "99 pop 20"
      const last = n ? null : take(new RegExp(String.raw`\b(${WORD}(?:(?: e | )${WORD})*)$`)); // "mercado cinquenta"
      if (n) note.amount = toNumber(n[1]);
      else if (last) note.amount = wordsToNumber(last[1]);
      else { // "trinta de gasolina"; "dois pães" is not money
        const loose = take(new RegExp(String.raw`\b(${WORD}(?:(?: e | )${WORD})*)(?= (?:de|do|da|no|na|com|em|pro|pra|para|pelo|pela|ontem|hoje)\b)`));
        if (loose) note.amount = wordsToNumber(loose[1]);
      }
    }
  }
  if (note.amount !== null && (!Number.isFinite(note.amount) || note.amount <= 0 || note.amount > 1e8)) note.amount = null;

  // ---- with which money
  const open = ctx.accounts.filter(a => a.ativa);
  const generic = /^(?:conta|cartao|corrente|banco|principal|reserva|credito|debito|poupanca|dinheiro|carteira)$/;
  let account = open.find(a => { const n = key(a.nome); return n.length > 2 && !generic.test(n) && ` ${key(text)} `.includes(` ${n} `); })
    ?? open.find(a => key(a.nome).split(' ').some(w => w.length > 3 && !generic.test(w) && new RegExp(String.raw`\b(?:no|na|do|da|pelo|pela|com|com o|com a|cartao|conta) ${w}\b`).test(low)));
  if (account) {
    for (const w of key(account.nome).split(' ')) take(new RegExp(String.raw`(?:\b(?:no|na|do|da|pelo|pela|com|com o|com a|de) )?(?:(?:cartao|conta) )?(?:do |da )?\b${w}\b`));
  } else {
    const only = (tipo: string) => { const l = open.filter(a => a.tipo === tipo); return l.length === 1 ? l[0] : undefined; };
    if (has(/\bcartao de credito\b|\b(?:no|na|com|com o|pelo) (?:cartao|credito)\b|\bcredito\b/) && !has(/fatura/)) account = only('cartao');
    else if (has(/\b(?:em|no|com) dinheiro\b/)) account = only('dinheiro');
    else if (has(/\b(?:no|com|por|via|pelo) (?:pix|debito)\b|^ *pix\b/)) account = only('conta');
  }
  take(/\b(?:no |na |com o |com |pelo |em |por |via )(?:cartao(?: de (?:credito|debito))?|credito|debito|dinheiro|pix)\b(?! de aniversario)/);

  // ---- what is left is the name, and maybe the category
  const tidy = (from: number, to: number): string => {
    const part = low.slice(from, to);
    let start = from + part.match(/^\s*/)![0].length;
    const filler = low.slice(start, to).match(FILLER);
    if (filler) start += filler[0].length;
    const end = start + low.slice(start, to).replace(/[\s.,;:!?-]+$/, '').replace(TAIL, '').replace(/[\s.,;:!?-]+$/, '').length;
    return text.slice(start, end).replace(/^[\s.,;:!-]+/, '').replace(/ (com|por) \s+de /gi, ' $1 ').replace(/ (?:por|a) \s+(?=(?:no|na|em) )/gi, ' ').replace(/ de (?=\s*(?:no|na|do|da|com|em|pro|pra) )/gi, ' ').replace(/\s+/g, ' ');
  };
  const mine = ctx.cats.filter(c => !note.kind || c.tipo === note.kind).map(c => ({ id: c.id, tipo: c.tipo, name: key(c.nome) })).filter(c => c.name.length > 2).sort((a, b) => b.name.length - a.name.length);
  let category: (typeof mine)[number] | undefined;
  let rest = '';
  if (!bank) {
    while (take(ASK));
    take(/\b(?:a|em) vista\b/); take(/\b(?:a|de|pela) (?:noite|tarde|manha|madrugada)\b/);
    const told = low.match(/\b(?:(?:na|a|da|em|de) )?categoria(?: (?:de|do|da|e))? ([a-z].*)/);
    if (told) {
      category = mine.find(c => key(told[1]).startsWith(c.name));
      if (category) take(new RegExp(String.raw`\b(?:(?:na|a|da|em|de) )?categoria(?: (?:de|do|da|e))? ${category.name.replace(/ /g, '[^a-z0-9]+')}`));
    }
    // "pão, leite e café" is one list, not three parts.
    const list = low.match(/\b[a-z]+(?:, [a-z]+)+ e [a-z]+\b(?! (?:foi|foram|deu|custou|eu|parcel|paguei|gastei))/);
    if (list?.index !== undefined && !mine.some(c => key(list[0]).includes(c.name)) && !/\b(?:foi|foram|hoje|ontem|paguei|gastei|parcelei|comprei|quero)\b/.test(list[0])) low = low.slice(0, list.index) + list[0].replace(/,/g, '_') + low.slice(list.index + list[0].length);
    const cuts: [number, number][] = []; let at = 0;
    for (const m of low.matchAll(BREAK)) { cuts.push([at, m.index]); at = m.index + m[0].length; }
    cuts.push([at, low.length]);
    const parts = cuts.map(([a, b]) => tidy(a, b)).filter(x => key(x).length > 1);
    const isCategory = (x: string) => mine.find(c => c.name === key(x));
    // "fui à farmácia e comprei remédio": the thing says more than the place.
    const bought = /^\W*(?:eu |ontem |hoje )*(?:fui|passei|fomos)\b/.test(low) ? low.match(/\bcomprei (?!no\b|na\b|em\b|com\b|\s)/) : null;
    const thing = bought?.index === undefined ? '' : tidy(bought.index, cuts.find(([, b]) => b > bought.index! + 8)?.[1] ?? low.length);
    rest = thing || (parts.find(x => !isCategory(x)) ?? parts[0] ?? '');
    // "cinema lazer", said without a pause: the category beside the name is not part of it. "Plano de saúde" stays whole.
    for (const c of category ? [] : mine) {
      const flat = plain(rest); const n = c.name.length;
      if (flat.length <= n + 2 || flat.length !== rest.length) continue;
      if (flat.endsWith(` ${c.name}`) && !/\b(?:de|do|da|dos|das|no|na|em|com|para|pra|e)$/.test(flat.slice(0, -n - 1))) { category = c; rest = rest.slice(0, -n - 1); break; }
      if (GROUP.test(c.name) && flat.startsWith(`${c.name} `) && !/^(?:de|do|da|dos|das|no|na|em|com|para|pra|e|escolar|public[oa]|medic[oa]|basic[oa]|online)\b/.test(flat.slice(n + 1))) { category = c; rest = rest.slice(n + 1); break; }
    }
    // "mercado, alimentação": what is not the name may be the category, said as it is written in the app.
    category ??= parts.filter(x => x !== rest).map(x => mine.find(c => ` ${key(x)} `.includes(` ${c.name} `))).find(Boolean);
  }
  note.title = named(bank && who ? who : bank ? 'Compra' : rest);
  if (bank && !who && note.kind === 'receita') note.title = 'Pix recebido';

  const known = learn(note.title, note.kind, ctx);
  note.kind ??= category?.tipo ?? known.kind;
  note.categoryId = category?.id ?? known.categoryId;
  note.accountId = account?.id ?? (open.some(a => a.id === known.accountId) ? known.accountId : null);
  const card = open.find(a => a.id === note.accountId)?.tipo === 'cartao';
  if (card && note.kind === 'receita') note.accountId = null;
  else if (card && !note.status) note.status = 'pendente'; // owed until the bill is paid
  return note;
}
