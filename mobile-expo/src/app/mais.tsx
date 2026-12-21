import { router } from 'expo-router';
import {
  BarChart3, ChevronRight, CloudUpload, Crown, FileUp, LogOut, Repeat, ShieldCheck, Tags, UserRound, Users, Wallet,
} from 'lucide-react-native';
import React from 'react';

import { IconTile, ListItem } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { signOut } from '@/lib/auth';
import { isDemo } from '@/lib/mode';
import { queryClient, useProfile } from '@/lib/queries';

type Item = { icon: typeof Wallet; title: string; help: string; route: string };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Planejamento',
    items: [
      { icon: BarChart3, title: 'Relatórios', help: 'Mensal, anual e por categoria', route: '/relatorios' },
      { icon: Wallet, title: 'Orçamento mensal', help: 'Quanto gastar em cada categoria', route: '/orcamento' },
      { icon: Repeat, title: 'Recorrências', help: 'Assinaturas e contas fixas', route: '/recorrencias' },
      { icon: Tags, title: 'Categorias e tags', help: 'Organize suas transações', route: '/categorias' },
    ],
  },
  {
    title: 'Dados',
    items: [
      { icon: FileUp, title: 'Importar extrato', help: 'Arquivos OFX ou CSV do banco', route: '/importar' },
      { icon: CloudUpload, title: 'Backup e sincronização', help: 'Exporte uma cópia dos seus dados', route: '/backup' },
    ],
  },
  {
    title: 'Conta',
    items: [
      { icon: Crown, title: 'Planos', help: 'Seu acesso e como continuar', route: '/planos' },
      { icon: Users, title: 'Família', help: 'Convide quem divide as contas', route: '/familia' },
      { icon: UserRound, title: 'Perfil e configurações', help: 'Seu nome e preferências', route: '/perfil' },
      { icon: ShieldCheck, title: 'Segurança', help: 'Verificação em duas etapas', route: '/seguranca' },
    ],
  },
];

export default function MoreTab() {
  const profile = useProfile();
  const name = profile.data?.nome || (isDemo() ? 'Visitante' : '');

  async function logout() {
    await signOut(() => queryClient.clear());
    router.replace('/');
  }

  return (
    <TabScreen tab="mais" kicker={name ? `Conectado como ${name}` : 'Sua conta'} title="Mais">
      <VStack className="gap-5">
        {isDemo() ? (
          <Box className="rounded-2xl bg-secondary px-4 py-3">
            <Text size="sm" className="text-secondary-foreground">Você está na demonstração. Os dados são de exemplo e somem ao sair.</Text>
          </Box>
        ) : null}
        {GROUPS.map(g => (
          <VStack key={g.title} className="gap-2">
            <Text size="xs" bold className="px-1 uppercase tracking-wider text-muted-foreground">{g.title}</Text>
            <Box className="rounded-2xl border border-border bg-card px-4">
              {g.items.map((it, k) => (
                <Pressable key={it.route} accessibilityRole="button" onPress={() => router.push(it.route as never)}>
                  <ListItem divider={k > 0} media={<IconTile icon={it.icon} tone="brand" />} title={it.title} description={it.help}
                    trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
                </Pressable>
              ))}
            </Box>
          </VStack>
        ))}
        <Pressable accessibilityRole="button" onPress={logout} className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-card hover:bg-secondary active:bg-secondary py-4">
          <Icon as={LogOut} size="md" className="text-destructive" />
          <Text bold className="text-destructive">{isDemo() ? 'Sair da demonstração' : 'Sair da conta'}</Text>
        </Pressable>
        <Text size="xs" className="text-center text-muted-foreground">Copiloto Financeiro 2.0.0, para maiores de 18 anos</Text>
      </VStack>
    </TabScreen>
  );
}
