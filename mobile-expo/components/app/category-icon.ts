// A picture for each category, found by words in its name, so a list can be scanned quickly.
import {
  ArrowDownRight, ArrowUpRight, Baby, Briefcase, Car, GraduationCap, HeartPulse, House, LucideIcon, PawPrint, PiggyBank, Shirt, ShoppingCart, Ticket, Tv, Utensils,
} from 'lucide-react-native';

const RULES: [RegExp, LucideIcon][] = [
  [/mercad|feira/, ShoppingCart],
  [/aliment|comida|restaur|lanche|padaria/, Utensils],
  [/morad|casa|alugu|habita|condom/, House],
  [/transp|carro|combust|gasolin|moto|uber/, Car],
  [/saude|farmac|medic|remedi/, HeartPulse],
  [/lazer|divers|viage|cinema/, Ticket],
  [/assinat|stream|internet|telef/, Tv],
  [/educa|escol|curso|faculd/, GraduationCap],
  [/salar|trabalh|freela|servic/, Briefcase],
  [/roupa|vestu/, Shirt],
  [/pet|cachorr|gato/, PawPrint],
  [/filh|crianc|bebe/, Baby],
  [/invest|poupan|reserv/, PiggyBank],
];

export function categoryIcon(name: string | undefined, income: boolean): LucideIcon {
  const plain = (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return RULES.find(([re]) => re.test(plain))?.[1] ?? (income ? ArrowUpRight : ArrowDownRight);
}
