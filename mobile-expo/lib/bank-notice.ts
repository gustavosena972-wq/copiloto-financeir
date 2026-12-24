// Understands a notice sent by a bank app. Pure rules, on the phone.
// What the notice says is read; what it does not say (a loan? a gift?) is left as a question.
export type NoticeKind =
  | 'gasto' | 'entrada'
  | 'estorno' // a purchase given back
  | 'fatura' // the card's bill was paid: its purchases are already written down
  | 'pagar' | 'receber' // scheduled, or a bill still to be paid
  | 'meu' // the person's own money changing places
  | 'duvida' // money is mentioned but the text is not clear: never guess, ask
  | 'ignorar'; // refused purchase, advertising, balance, bill closed...
export type Notice = {
  kind: NoticeKind; amount: number | null; who: string;
  /** The notice cannot tell what it was for: ask before writing it down. */
  ask: boolean;
  installments: number; card: string | null; date: string | null;
};

const plain = (s: string) => Array.from(s, c => (c.length > 1 ? ' ' : c.normalize('NFD')[0].toLowerCase()[0] ?? ' ')).join('');
const pad = (n: number) => String(n).padStart(2, '0');
const MONEY = /r\$ ?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g;
const toNumber = (s: string) => Number(/^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, '') : s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);

const REFUSED = /recusad|negad[ao]|rejeitad|nao (?:foi possivel|conclu|aprov|autoriz|realiz|complet)|(?:houve|ocorreu) um (?:erro|problema)|problema (?:no|com|na)|nao (?:foi |pode ser |esta )?(?:autorizad|aprovad|realizad|concluid|efetuad|processad|completad)|nao (?:conseguimos|deu certo|passou)|falh(?:ou|a)|sem limite|saldo insuficiente|limite insuficiente|expirou|tentativa de|bloquead|agendamento (?:foi )?cancelad|(?:pix|pagamento|transferencia) (?:foi )?cancelad/;
// The bank wants an answer or gives a code: nothing happened yet.
const CHECK = /suspeit|reconhece|foi voce|autorize|confirme|codigo|token|senha/;
const BACK = /estorn|reembols|compra (?:foi )?(?:cancelad|devolvid)|cancelamento d[ae] (?:sua )?compra|pix devolvid|(?:recebeu|recebida) (?:um |uma |a )?devolucao|devolucao (?:de pix |do pix )?recebid|devolveu|de volta\b(?! em)|voltou para sua conta/;
const BILL_PAID = /por pagar (?:a |sua )*fatura|pagamento (?:d[aeo] )?(?:sua |seu )?(?:fatura|cartao)|fatura (?:\S+ ){0,3}(?:foi )?paga|(?:pagou|paguei) (?:a |sua )*fatura|voce pagou (?:\S+ ){0,4}fatura|recebemos (?:o |seu |o seu )?pagamento|fatura (?:\S+ ){0,3}(?:debitada|quitada)/;
const BILL_INFO = /fatura/;
const URGES = /\b(?:ganhe|aproveite|contrate|simule|peca|garanta|invista|parcele|antecipe|economize|concorra|indique|participe|conheca|descubra|faca|use|compre|receba|ative|cadastre|traga|convide|assine|renegocie|negocie|quite|troque|temos|so hoje|que tal|precisa de|quer (?:um|uma|mais|ter|antecipar)|voce pode|ate)\b/;
const OFFER = /pre ?-?aprovad|oferta|promocao|emprestimo|credito (?:disponivel|liberado|aprovado|pessoal|especial)|limite|proposta|pontos|de volta em|acima de r\$|frete|cupom|desconto|sorteio|seguro por|a partir de|rende(?:u|ndo)?\b|rendimento(?! resgat)|economizou|meta atingida|\boff\b|credito de r\$ ?[\d.,]+ para|por r\$ ?[\d.,]+ ao mes|black friday|consorcio|financiamento|cotacao|dolar|cashback de ate/;
const BALANCE = /\b(?:seu saldo|saldo (?:atual|disponivel|em conta|da conta)|resumo|voce (?:ja )?gastou|seus gastos|total gasto|gastos d[oea])\b/;
const OWN = /entre (?:suas |minhas )?contas|mesma titularidade|para voce mesm|de voce mesm|sua (?:outra )?conta (?:no|na|do|da)|\bsaque\b|sacou|aplicacao|aplicou|investiu|investimento de|resgat|caixinha|cofrinho|porquinho|dinheiro guardado|guardou|voce guardou|retirou d[aeo]|poupanca|minha conta|voce moveu|voce depositou|contas proprias|objetivo|\bacoes\b|tesouro|\bcdb\b/;
const LATER = /\bagend(?!a\b)|\bsera\b|vai ser|te cobrando|previst|\bvence\b|vencimento|a vencer|vencid|boleto (?:registrado|emitido|disponivel|em seu|no seu)|(?:novo|um) boleto|programad|para pagar|a pagar|quer receber|proxima parcela|cobranca|cobrou|pediu|esta pedindo|solicitou|lembrete/;
const IN_LATER = /agendou (?:um |uma )?(?:pix|transferencia|pagamento)(?: de r\$ ?[\d.,]*\d)? (?:para|pra) voce|recebera|vai receber|sera creditad/;
const OUT_SURE = /foi recebid[oa] por|recebeu (?:o )?(?:seu|sua) (?:pix|transferencia|pagamento)|chegou (?:para|pra|ao)|voce devolveu/;
// Only wording that leaves no doubt about which way the money went.
const IN = /voce recebeu|(?:pix|ted|doc|transferencia|pagamento|deposito|recebimento|valor)\b[^.]*\brecebid[oa]|recebid[oa]s? de|r\$ ?[\d.,]*\d recebid|recebemos uma? |recebimento de|(?:enviou|fez|mandou|transferiu|depositou) [^.]*(?:para|pra) voce|te (?:enviou|mandou|transferiu|pagou|fez|enviar|mandar|transferir|pagar)|depositad[oa]|restituicao|entrou dinheiro|dinheiro na conta|salari|decimo terceiro|creditad[oa]|credito em (?:sua )?conta|deposito (?:de|recebid)|pix na conta|chegou um pix|cashback|(?<!voce )(?<!voce ja )\bpagou r\$/;
const OUT = /(?:compra|transacao)\b[^.]*\b(?:aprovad|autorizad|realizad|efetuad)|(?:compra|transacao) (?:aprovad|autorizad|realizad)|compra (?:de|no valor de|por aproximacao de|em \d+x de) r\$|compra n[oa] (?:credito|debito|cartao)|nova compra|voce (?:pagou|enviou|mandou|transferiu|comprou|fez|gastou)|(?:pix|transferencia|ted|doc) (?:enviad|realizad|efetuad|feit)|(?:pix|transferencia)\b[^.]*\b(?:enviad|realizad|efetuad|concluid)|pagamento\b[^.]*\b(?:realizad|efetuad|aprovad|confirmad|concluid)|pagamento via|(?:boleto|conta|cobranca|ipva|iptu|imposto|parcela)\b[^.]*\bpag[oa]\b|debito automatico|debito de r\$|debitad[oa]|tarifa|anuidade|assinatura\b[^.]*renovad|foi pag[oa]\b|pagamos (?:a |o )?(?:sua|seu)|cobrad[oa]|cartao\b[^.]*\busado|voce usou seu cartao/;
export const COMPANY = /\b(?:ltda|s\.?\/?a\.?|me|mei|eireli|epp|cia|comercio|servicos|industria|empresa|loja|lojas|mercado|supermercado|padaria|posto|farmacia|drogaria|restaurante|lanchonete|pagamentos|instituicao|banco|prefeitura|condominio|escola|colegio|academia|clinica|energia|telecom|tecnologia|digital|distribuidora|holding|associacao|igreja|inss|governo|uber|ifood|99|netflix|spotify|amazon|shopee|mercado livre|google|claro|vivo|tim|enel|cemig|copasa|sabesp|light)\b/;

const SMALL = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E', 'EM']);
function named(s: string): string {
  const t = s.replace(/\*/g, ' ').replace(/\s+/g, ' ').replace(/^[\s"'“:.,-]+|[\s"'”:.,;!-]+$/g, '');
  if (t.length <= 3 || t !== t.toUpperCase()) return (/^[a-z][A-Z]/.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1)).slice(0, 80); // iFood stays iFood
  // Banks shout; people do not. Short codes such as "SP" stay as they are.
  return t.split(' ').map((w, k) => (k && SMALL.has(w) ? w.toLowerCase() : /^\w\.\w/.test(w) || w.length <= 2 && !/[AEIOU]/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ').slice(0, 80);
}

// Where a name ends: a whole word, the beginning of a word, or a sign.
const END = String.raw`(?= (?:(?:no dia|dia|as \d+|no valor|valor|no cartao|na conta|com|via|por|pelo|foi|esta|no seu|na sua|para|pra|no debito|no credito|e|em|sera|vence|te|fez|enviou|recebeu|cobrou|pediu|hoje|amanha|ontem|ja|cpf|cnpj|chave|agencia|ate)\b|(?:aprovad|realizad|efetuad|agendad|parcelad|cancelad|estornad|recusad|negad|voltou|voltaram|creditad|concluid|executad|programad|devolv|quer|no app|agendou|confirmad|debitad)|(?:d[oa] |no |na )?banco\b|nu pagamentos|instituicao de pagamento|(?:de )?r\$|\(|- |\d{2}\/\d{2})|\. |[;,!?(\n]|\.$|$|: )`;
const NOT_NAME = /^(?:r\$|\d|(?:voce|suas?|seus?|o|a|um|uma)$|(?:sua|seu|minha|meu) (?:cart|conta|pix|saldo|limite|cpf|fatura|compra|banco|app|celular|reserva|dinheiro|pagamento|boleto|transfer)|(?:o |a |um |uma |novo |nova )?(?:cartao|conta|credito|debito|pix|boleto|compra|transacao|pagamento|transferencia|valor|tarifa|deposito|salario|saldo|limite|cashback|qr code|funcao|origem|minimo|app|contas|aproximacao|seguranca|falta|hoje|ontem|amanha|oba|eba|pronto|chegou|cobranca|mensalidade|fatura|luz|lembrete)\b|(?:aprovad|realizad|efetuad|debitad|cobrad|cancelad|estornad|agendad|pag[oa]$|com sucesso|foi\b|esta |ja |para |compras |quer |\d+x))/;

function whoIn(text: string, low: string, kind: NoticeKind): string {
  /** Tries every place the words appear, and takes the first that holds a name. */
  const grab = (before: string): string => {
    for (const m of low.matchAll(new RegExp(`${before}(?:estabelecimento |favorecido |o estabelecimento )?([a-z0-9].*?)${END}`, 'g'))) {
      const at = m.index + m[0].length - m[1].length;
      if (!NOT_NAME.test(m[1].trim())) return named(text.slice(at, at + m[1].length));
    }
    return '';
  };
  const after = (words: string) => grab(String.raw`\b(?:${words}):? `);
  const opens = low.match(/(?:^|[.:!] )((?!voce|seu |sua |o pix|pix|compra|transf|pagam|oba|eba|recebemos)[a-z][a-z .&'-]{1,60}?) (?:te (?:enviou|mandou|transferiu|pagou|fez)|(?:enviou|fez|mandou|transferiu|pagou|devolveu|pediu) (?:um|uma|r\$)|recebeu (?:o )?(?:seu|sua)|cobrou|agendou|esta pedindo|solicitou)/);
  if (opens?.index !== undefined) { const at = opens.index + opens[0].indexOf(opens[1]); return named(text.slice(at, at + opens[1].length)); }
  const tail = () => grab(String.raw`r\$ ?[\d.,]*\d[,:.]? (?:- )?(?:(?:de|da|do|em|no|na) )?`) || grab(String.raw`[,:] `);
  if (kind === 'entrada' || kind === 'receber') return after('de|da|do|remetente|pagador|origem') || after('por') || tail() || after('em|no|na');
  if (kind === 'estorno') return after('em|no|na') || after('de|da|do') || tail() || after('por');
  if (kind === 'gasto' && /recebid[oa] por/.test(low)) return after('por');
  return after('em|no|na|para|pra|ao|estabelecimento|favorecido|destinatario|loja|beneficiario') || tail() || after('de|da|do') || after('por');
}

export function readNotice(input: string, today: string): Notice {
  const text = input.normalize('NFC').replace(/[\ud800-\udfff\ufe0f\u200d]/g, ' ').replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '. ').trim().slice(0, 500);
  const low = plain(text);
  const out: Notice = { kind: 'ignorar', amount: null, who: '', ask: false, installments: 1, card: low.match(/final(?: em)? (\d{4})/)?.[1] ?? null, date: null };

  // The money that moved, not the balance or the limit that is left.
  const sums = [...low.matchAll(MONEY)].map(m => ({ v: toNumber(m[1]), before: low.slice(Math.max(0, m.index - 28), m.index), at: m.index }));
  const moved = sums.find(s => !/(?:limite|saldo|disponivel|total|restante|fatura atual)[^.]*$/.test(s.before)) ?? sums[0];
  if (!moved || !(moved.v > 0)) return out;
  out.amount = moved.v;

  const parts = low.match(/\bem (\d{1,2}) ?(?:x|vezes|parcelas)\b|\b(\d{1,2}) ?x de r\$/);
  if (parts) out.installments = Math.min(30, Math.max(1, Number(parts[1] ?? parts[2])));
  if (parts?.[2] || /em \d{1,2} ?(?:x|vezes|parcelas) de r\$/.test(low)) { if (sums.length === 1) out.amount = Math.round(moved.v * out.installments * 100) / 100; }

  const day = low.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?\b/);
  if (day) {
    const y = day[3] ? Number(day[3].length === 2 ? `20${day[3]}` : day[3]) : Number(today.slice(0, 4));
    const x = new Date(y, Number(day[2]) - 1, Number(day[1]));
    if (x.getMonth() === Number(day[2]) - 1) out.date = `${y}-${pad(Number(day[2]))}-${pad(Number(day[1]))}`;
  }

  const has = (re: RegExp) => re.test(low);
  const urge = low.search(URGES);
  // Something that already happened. An advertisement calls to act before it, or instead of it.
  const done = low.search(/aprovad|realizad|efetuad|enviad|recebid|recebeu|voce (?:pagou|enviou|transferiu|comprou|fez|sacou|guardou|resgatou)|te (?:enviou|mandou|transferiu|pagou|fez)|transacao|debitad|creditad|caiu|estorn|agendad|\bpag[oa]\b|saque de|compra (?:de|no|em|com)/);
  const advert = (urge >= 0 && (done < 0 || urge < done)) || (has(OFFER) && !has(/compra (?:\S+ ){0,6}?aprovada|compra (?:de|no valor|em|com|no) |pix (?:enviad|recebid|realizad|agendad)|voce (?:recebeu|pagou|enviou|transferiu|fez)|parcela|pagamento (?:de|do|da|realizad|efetuad|agendad)|debito automatico|debitad|vence|cashback/)) || has(/pre ?-?aprovad|ganhe|sorteio/);

  if (has(REFUSED) || has(CHECK)) return out;
  if (has(BACK)) out.kind = has(/voce devolveu/) ? 'gasto' : 'estorno';
  else if (has(BILL_PAID) && !has(/agendad|previst|\bsera\b/)) out.kind = 'fatura';
  else if (has(BILL_INFO) && !has(/compra (?:\S+ ){0,6}?(?:aprovada|autorizada)/)) return out;
  else if (has(/voce gastou r\$ ?[\d.,]*\d (?:em|no|na)\b/)) out.kind = 'duvida'; // one purchase, or the sum of a category?
  else if (advert || (has(BALANCE) && !has(/aprovada|voce (?:recebeu|pagou|enviou)|enviad|recebid|realizad/))) return out;
  else if (has(OWN)) out.kind = 'meu';
  else if (has(IN_LATER)) out.kind = 'receber';
  else if (has(LATER) && !has(/agendad\S* (?:enviad|realizad|pag|efetuad)|agendad\S* .*(?:foi|ja foi) (?:enviad|realizad|pag|efetuad|conclu|debitad)|compra (?:\S+ ){0,6}?aprovada|(?:boleto|cobranca) (?:\S+ ){0,3}?pag[oa]|pagamento (?:de |do )?(?:boleto|cobranca) (?:\S+ ){0,5}?(?:realizad|efetuad)|voce pagou/)) out.kind = 'pagar';
  else if (has(OUT_SURE) || has(/(?:seu pix|sua transferencia) [^.]*(?:caiu|chegou)/)) out.kind = 'gasto';
  else if (has(/voce (?:pagou|enviou|mandou|transferiu|comprou|fez)|(?:pix|transferencia) enviad|compra (?:\S+ ){0,8}?(?:aprovada|autorizada)/)) out.kind = 'gasto';
  else if (has(IN)) out.kind = 'entrada';
  else if (has(OUT)) out.kind = 'gasto';
  else out.kind = 'duvida';

  out.who = whoIn(text, low, out.kind);
  const sent = has(/pix|transferencia|transferiu|ted\b|enviou|mandou|recebeu|recebid|deposit|te pagou/) && !has(/compra|boleto|debito automatico|cashback|salario/);
  out.ask = out.kind === 'duvida' || (out.kind === 'gasto' || out.kind === 'entrada') && sent && !COMPANY.test(plain(out.who));
  return out;
}
