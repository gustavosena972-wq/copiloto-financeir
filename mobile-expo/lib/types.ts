// Domain types shared by the screens, the demo store and the Supabase store.

export type Kind = 'receita' | 'despesa' | 'transferencia';
export type Status = 'pendente' | 'pago' | 'atrasado';

export type Tx = {
  id: string;
  kind: Kind;
  title: string;
  amount: number;
  status: Status;
  date: string | null; // due date, yyyy-mm-dd
  paidAt: string | null;
  month: number; // 1-12, the budget month the entry belongs to
  year: number;
  categoryId: string | null;
  accountId: string | null;
  toAccountId?: string | null; // transfers only: where the money went
  tagIds: string[];
  installment: { n: number; total: number } | null;
  recurrent: boolean;
  note: string | null;
  /** Login of who wrote it down. */
  byId?: string | null;
  /** Unpaid card purchases only: the card, and the day its bill is due (null when the card has no due day). */
  card?: { id: string; nome: string; due: string | null; year: number; month: number };
};

export type TxInput = {
  kind: 'receita' | 'despesa';
  title: string;
  amount: number;
  date: string; // yyyy-mm-dd
  status: 'pendente' | 'pago';
  categoryId: string | null;
  accountId: string | null;
  tagIds: string[];
  installments: number;
  note: string | null;
};

export type TransferInput = { fromId: string; toId: string; amount: number; date: string; title: string; note: string | null };

export type Category = { id: string; nome: string; tipo: 'receita' | 'despesa'; cor: string | null; /** The most the family wants to spend on it per month. */ limite?: number | null };
export type Tag = { id: string; nome: string };

export type AccountType = 'conta' | 'cartao' | 'dinheiro' | 'investimento';
export type Account = {
  id: string;
  nome: string;
  tipo: AccountType;
  saldoInicial: number;
  limite: number | null;
  diaFechamento: number | null;
  diaVencimento: number | null;
  ativa: boolean;
  /** Only the person who created it sees it, and everything written in it. */
  particular: boolean;
};
export type AccountInput = Omit<Account, 'id'> & { id?: string };

export type GoalType = 'economia' | 'reserva_emergencia' | 'sonho';
export type Goal = { id: string; nome: string; tipo: GoalType; alvo: number; atual: number; prazo: string | null };
export type GoalInput = Omit<Goal, 'id' | 'atual'> & { id?: string; guardado?: number };

export type Frequency = 'mensal' | 'bimestral' | 'trimestral' | 'semestral' | 'anual';
export type Recurrence = {
  id: string;
  descricao: string;
  tipo: 'receita' | 'despesa';
  valor: number;
  categoryId: string | null;
  accountId: string | null;
  frequencia: Frequency;
  diaMes: number;
  dataInicio: string;
  ativa: boolean;
};
export type RecurrenceInput = Omit<Recurrence, 'id'> & { id?: string };

export type Profile = { nome: string; /** Key of one of the drawn faces (components/app/face.tsx); older accounts may hold an emoji, shown as the initial. */
  emoji: string | null; username: string | null; moeda: string; trialDaysLeft: number | null };

export type AccessState = 'paid' | 'trial' | 'ended' | 'free';
export type PlanKey = 'pro' | 'max' | 'ultra';
export type Access = {
  state: AccessState;
  plan: PlanKey | null;
  until: string | null;
  daysLeft: number | null;
  role: string;
  userId: string;
  familyId: string;
  memberCount: number;
  memberLimit: number | null;
  /** The plan is a subscription that Google charges again on `until`. */
  renews: boolean;
  yearly: boolean;
  /** False when the plan became smaller than the family and this person was left out: sees everything, writes nothing. */
  fits: boolean;
};
export type Member = { id: string; nome: string; papel: string; /** This is the signed-in person. */ eu: boolean; /** Has a login, so it can take over the family. */ login: boolean; userId: string | null };
export type Invite = { de: string; pessoas: number };

export type ImportItem = { tipo: 'receita' | 'despesa'; descricao: string; valor: number; data: string; categoryId?: string | null };

export interface Repo {
  profile(): Promise<Profile>;
  updateProfile(p: { nome?: string; emoji?: string | null; moeda?: string }): Promise<void>;
  access(): Promise<Access>;
  members(): Promise<Member[]>;
  createInvite(role: 'editor' | 'leitor'): Promise<string>;
  /** Who sent an invite, or null when it is not valid any more. */
  readInvite(code: string): Promise<Invite | null>;
  /** Joins that family with the account the person already has. `bring` takes along what was written alone; if not, it stays saved for when they leave. */
  joinFamily(code: string, bring: boolean): Promise<void>;
  /** Takes someone out of the family. Only the person in charge can. */
  removeMember(id: string): Promise<void>;
  /** Leaves the family. The person in charge names who takes over. */
  leaveFamily(successorId: string | null): Promise<void>;
  deleteMyAccount(): Promise<void>;

  month(year: number, month: number): Promise<Tx[]>;
  year(year: number): Promise<Tx[]>;
  createTx(input: TxInput): Promise<void>;
  updateTx(id: string, input: TxInput): Promise<void>;
  /** Moves money between accounts. It is neither income nor expense. With `id`, edits that transfer. */
  saveTransfer(input: TransferInput, id?: string): Promise<void>;
  /** Resolves to a function that puts the entry back as it was. */
  deleteTx(id: string): Promise<() => Promise<void>>;
  setPaid(ids: string[], paid: boolean): Promise<void>;

  categories(): Promise<Category[]>;
  createCategory(nome: string, tipo: 'receita' | 'despesa'): Promise<void>;
  renameCategory(id: string, nome: string): Promise<void>;
  deleteCategory(id: string): Promise<void>;
  /** Null takes the limit away. */
  setLimit(categoryId: string, limit: number | null): Promise<void>;
  tags(): Promise<Tag[]>;
  createTag(nome: string): Promise<void>;
  renameTag(id: string, nome: string): Promise<void>;
  deleteTag(id: string): Promise<void>;

  accounts(): Promise<Account[]>;
  balances(): Promise<Record<string, number>>;
  saveAccount(a: AccountInput): Promise<void>;
  deleteAccount(id: string): Promise<void>;

  goals(): Promise<Goal[]>;
  saveGoal(g: GoalInput): Promise<void>;
  deposit(goalId: string, valor: number): Promise<void>;
  deleteGoal(id: string): Promise<void>;


  recurrences(): Promise<Recurrence[]>;
  saveRecurrence(r: RecurrenceInput): Promise<void>;
  toggleRecurrence(id: string, ativa: boolean): Promise<void>;
  deleteRecurrence(id: string): Promise<void>;
  generateRecurrences(year: number, month: number): Promise<number>;

  importItems(items: ImportItem[]): Promise<number>;
  exportAll(): Promise<unknown>;
}
