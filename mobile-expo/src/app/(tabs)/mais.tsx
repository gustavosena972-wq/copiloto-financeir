import { router } from 'expo-router';
import {
  BarChart3, ChevronRight, CloudUpload, Crown, Gauge, LogOut, Repeat, UserRound, Users, Bell, Landmark, MessageCircle } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Linking } from 'react-native';

import { IconTile, ListItem } from '@/components/app/kit';
import { TabScreen } from '@/components/app/shell';
import { SwitchAccount } from '@/components/app/switch-account';
import { ROW } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { APP_NAME, supportUrl } from '@/lib/config';
import { signOut } from '@/lib/auth';
import { canReadNotices } from '@/lib/bank-notices';
import { isDemo } from '@/lib/mode';
import { rememberAccount } from '@/lib/phone-accounts';
import { queryClient, useProfile } from '@/lib/queries';

type Item = { icon: typeof Crown; title: string; help: string; route: string };
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Seu dinheiro',
    items: [
      { icon: Bell, title: 'Lembretes', help: 'Avisos de contas e do seu mês', route: '/lembretes' },
      { icon: Landmark, title: 'Avisos do banco', help: 'O Zelo lê o aviso e pergunta o que foi', route: '/avisos-banco' },
      { icon: Repeat, title: 'Contas fixas', help: 'O que se repete todo mês', route: '/recorrencias' },
      { icon: Gauge, title: 'Limites de gasto', help: 'Um máximo por mês para cada gasto', route: '/limites' },
      { icon: BarChart3, title: 'Relatórios', help: 'Para onde foi o dinheiro no mês e no ano', route: '/relatorios' },
    ],
  },
  {
    title: 'Você e a família',
    items: [
      { icon: UserRound, title: 'Perfil e configurações', help: 'Nome, rosto, moeda e segurança', route: '/perfil' },
      { icon: Users, title: 'Família', help: 'Cuidem do dinheiro juntos', route: '/familia' },
      { icon: Crown, title: 'Planos', help: 'Seu acesso e os preços', route: '/planos' },
      { icon: CloudUpload, title: 'Seus dados', help: 'Importar extrato e fazer backup', route: '/backup' },
    ],
  },
];

export default function MoreTab() {
  const help = supportUrl();

  const username = useProfile().data?.username;
  useEffect(() => { if (username && !isDemo()) void rememberAccount(username); }, [username]);

  /** Switching keeps the user name on the login screen; leaving forgets it. */
  async function logout(next?: string) {
    await signOut(() => queryClient.clear(), next !== undefined || isDemo() ? null : username);
    router.replace(next === undefined ? '/' : { pathname: '/', params: { usuario: next } });
  }

  return (
    <TabScreen tab="mais" profile={false} title="Mais">
      <VStack className="gap-6">
        {isDemo() ? (
          <Box className="rounded-2xl bg-secondary px-4 py-3">
            <Text size="sm" className="text-secondary-foreground">Você está na demonstração. Os dados são de exemplo e somem ao sair.</Text>
          </Box>
        ) : null}
        {GROUPS.map(g => (
          <VStack key={g.title} className="gap-2">
            <Text size="xs" bold className="px-1 uppercase tracking-wider text-muted-foreground">{g.title}</Text>
            <Box className="rounded-2xl border border-border bg-card px-5">
              {g.items.filter(it => it.route !== '/avisos-banco' || canReadNotices()).map((it, k) => (
                <Pressable key={it.route} accessibilityRole="button" onPress={() => router.push(it.route as never)} className={ROW}>
                  <ListItem divider={k > 0} media={<IconTile icon={it.icon} tone="brand" />} title={it.title} description={it.help}
                    trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
                </Pressable>
              ))}
            </Box>
          </VStack>
        ))}
        {help ? (
          <VStack className="gap-2">
            <Text size="xs" bold className="px-1 uppercase tracking-wider text-muted-foreground">Ajuda</Text>
            <Box className="rounded-2xl border border-border bg-card px-5">
              <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(help); }} className={ROW}>
                <ListItem media={<IconTile icon={MessageCircle} tone="brand" />} title="Fale com a gente" description="Tire suas dúvidas pelo WhatsApp"
                  trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
              </Pressable>
            </Box>
          </VStack>
        ) : null}
        <VStack className="gap-3">
        <SwitchAccount current={username} onPick={u => logout(u)} />
        <Pressable accessibilityRole="button" onPress={() => logout()} className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-card hover:bg-secondary active:bg-secondary py-4">
          <Icon as={LogOut} size="md" className="text-destructive" />
          <Text bold className="text-destructive">{isDemo() ? 'Sair da demonstração' : 'Sair da conta'}</Text>
        </Pressable>
        </VStack>
        <Text size="xs" className="text-center text-muted-foreground">{APP_NAME} 2.0.0, para maiores de 18 anos</Text>
      </VStack>
    </TabScreen>
  );
}
