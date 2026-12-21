import { Banknote, CreditCard, Landmark, LineChart, LucideIcon } from 'lucide-react-native';

import type { AccountType } from '@/lib/types';

export const ACCOUNT_ICON: Record<AccountType, LucideIcon> = { conta: Landmark, cartao: CreditCard, dinheiro: Banknote, investimento: LineChart };
export const ACCOUNT_LABEL: Record<AccountType, string> = { conta: 'Conta bancária', cartao: 'Cartão de crédito', dinheiro: 'Dinheiro', investimento: 'Investimento' };
