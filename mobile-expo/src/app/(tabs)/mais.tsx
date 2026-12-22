import { router } from 'expo-router';
import {
  BarChart3, ChevronRight, CloudUpload, Crown, LogOut, Repeat, UserRound, Users, Wallet,
} from 'lucide-react-native';
import React from 'react';

import { IconTile, ListItem } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { APP_NAME } from '@/lib/config';
import { signOut } from '@/lib/auth';
import { isDemo } from '@/lib/mode';
import { queryClient } from '@/lib/queries';

type Item = { icon: typeof Wallet; title: string; help: string; route: string };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Seu dinheiro',
    items: [
      { icon: Repeat, title: 'Contas fixas', help: 'O que se repete todo mês', route: '/recorrencias' },
      { icon: Wallet, title: 'Orçamento mensal', help: 'Até quanto você quer gastar', route: '/orcamento' },
      { icon: BarChart3, title: 'Relatórios', help: 'Como foi o mês e o ano', route: '/relatorios' },
    ],
  },
  {
    title: 'Você e a família',
    items: [
      { icon: UserRound, title: 'Perfil e configurações', help: 'Nome, emoji, categorias e segurança', route: '/perfil' },
      { icon: Users, title: 'Família', help: 'Convide quem divide as contas', route: '/familia' },
      { icon: Crown, title: 'Planos', help: 'Seu acesso e os preços', route: '/planos' },
      { icon: CloudUpload, title: 'Seus dados', help: 'Importar extrato e fazer backup', route: '/backup' },
    ],
  },
];

export default function MoreTab() {
  async function logout() {
    await signOut(() => queryClient.clear());
    router.replace('/');
  }

  return (
    <TabScreen tab="mais" profile={false} title="Mais">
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
        <Text size="xs" className="text-center text-muted-foreground">{APP_NAME} 2.0.0, para maiores de 18 anos</Text>
      </VStack>
    </TabScreen>
  );
}
