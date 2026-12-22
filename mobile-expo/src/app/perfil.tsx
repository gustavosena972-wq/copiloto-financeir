import { router } from 'expo-router';
import { Linking } from 'react-native';
import { ChevronRight, FileText, Pencil, ShieldCheck, Tags, Trash2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';

import { Chip, ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile, ListItem } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { toast } from '@/components/app/toast';
import { ROW, LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { SITE_URL } from '@/lib/config';
import { useProfile, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { CURRENCIES } from '@/lib/stats';

const EMOJIS = ['😀', '😎', '🤓', '🥳', '😌', '🤠', '👩', '👨', '👵', '👴', '🦊', '🐶', '🐱', '🦁', '🐢', '🦉', '🌻', '🌵', '⚽', '🎸', '☕', '🚲', '🏖️', '🚀'];

export default function ProfileScreen() {
  const profile = useProfile();
  const [nome, setNome] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [picking, setPicking] = useState(false);
  const saveEmoji = useWrite((emoji: string | null) => repo().updateProfile({ emoji }));
  const saveCurrency = useWrite((moeda: string) => repo().updateProfile({ moeda }));
  const save = useWrite((n: string) => repo().updateProfile({ nome: n }));

  useEffect(() => { if (profile.data) setNome(profile.data.nome); }, [profile.data]);

  async function submit() {
    setError(null); setMsg(null);
    const n = nome.trim();
    if (n.length < 2 || n.length > 80) { setError('Informe seu nome (2 a 80 caracteres).'); return; }
    try { await save.mutateAsync(n); setMsg('Perfil atualizado.'); } catch (e) { setError((e as Error).message); }
  }

  async function pick(emoji: string | null) {
    setError(null);
    try { await saveEmoji.mutateAsync(emoji); setPicking(false); } catch (e) { setError((e as Error).message); }
  }

  async function pickCurrency(code: string | null) {
    if (!code || code === profile.data?.moeda) return;
    setError(null);
    try { await saveCurrency.mutateAsync(code); toast(`Moeda: ${CURRENCIES.find(c => c.code === code)?.name}`); } catch (e) { setError((e as Error).message); }
  }

  const p = profile.data;
  return (
    <InnerScreen title="Perfil e configurações" fallback="/mais" loading={profile.isLoading} error={profile.error}>
      <VStack className="gap-4">
        <VStack className="items-center gap-2 py-2">
          <Pressable accessibilityRole="button" accessibilityLabel="Trocar emoji do perfil" accessibilityState={{ expanded: picking }} onPress={() => setPicking(v => !v)} className={LINK}>
            <Box className={`h-24 w-24 items-center justify-center rounded-full ${p?.emoji ? 'bg-secondary' : 'bg-primary'}`}>
              {p?.emoji ? <Text className="text-5xl leading-[60px]">{p.emoji}</Text>
                : <Text className="text-3xl font-bold text-primary-foreground">{(p?.nome || '?').charAt(0).toUpperCase()}</Text>}
            </Box>
            <Box className="absolute bottom-0 right-0 h-8 w-8 items-center justify-center rounded-full border-2 border-background bg-highlight">
              <Icon as={Pencil} size="xs" className="text-highlight-foreground" />
            </Box>
          </Pressable>
          <Text bold size="lg" className="text-foreground">{p?.nome}</Text>
          {p?.username ? <Text size="sm" className="text-muted-foreground">@{p.username}</Text> : null}
        </VStack>
        {picking ? (
          <FormCard title="Escolha seu emoji">
            <HStack className="flex-wrap justify-center gap-2">
              {EMOJIS.map(e => (
                <Pressable key={e} accessibilityRole="button" accessibilityLabel={`Usar ${e}`} accessibilityState={{ selected: p?.emoji === e }} onPress={() => pick(e)}
                  className={`h-12 w-12 items-center justify-center rounded-2xl hover:bg-border active:bg-border ${p?.emoji === e ? 'border-2 border-highlight bg-card' : 'bg-secondary'}`}>
                  <Text size="2xl">{e}</Text>
                </Pressable>
              ))}
            </HStack>
            {p?.emoji ? <Pressable accessibilityRole="button" onPress={() => pick(null)} className={`${LINK} items-center py-1`}><Text size="sm" bold className="text-foreground">Usar a letra do nome</Text></Pressable> : null}
          </FormCard>
        ) : null}
        <FormCard title="Dados">
          <Field label="Nome" value={nome} onChangeText={setNome} maxLength={80} />
          {p?.username ? <Field label="Usuário de login" value={p.username} editable={false} help="O usuário não pode ser trocado." /> : null}
          <PrimaryButton label="Salvar" onPress={submit} busy={save.isPending} />
        </FormCard>
        <Notice message={msg} />
        <ErrorBox message={error} />
        <FormCard title="Moeda">
          <HStack className="flex-wrap gap-2">
            {CURRENCIES.filter((c, k) => k < 3 || more || c.code === p?.moeda).map(c => (
              <Chip key={c.code} label={`${c.name} (${c.symbol})`} on={(p?.moeda ?? 'BRL') === c.code} onPress={() => pickCurrency(c.code)} />
            ))}
            {more ? null : <Chip label="Outras" on={false} onPress={() => setMore(true)} />}
          </HStack>
          <Text size="sm" className="text-muted-foreground">Muda o símbolo no app todo, só para você. Os valores não são convertidos.</Text>
        </FormCard>
        <Box className="rounded-2xl border border-border bg-card px-5">
          <Pressable accessibilityRole="button" onPress={() => router.push('/categorias')} className={ROW}>
            <ListItem media={<IconTile icon={Tags} tone="brand" />} title="Categorias e tags" description="Organize suas transações" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/seguranca')} className={ROW}>
            <ListItem divider media={<IconTile icon={ShieldCheck} tone="brand" />} title="Segurança" description="Verificação em duas etapas" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`${SITE_URL}/privacidade.html`)} className={ROW}>
            <ListItem divider media={<IconTile icon={FileText} tone="neutral" />} title="Política de privacidade" description="Como seus dados são tratados (LGPD)" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`${SITE_URL}/termos.html`)} className={ROW}>
            <ListItem divider media={<IconTile icon={FileText} tone="neutral" />} title="Termos de uso" description="Regras, arrependimento e reembolso" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push('/licencas' as never)} className={ROW}>
            <ListItem divider media={<IconTile icon={FileText} tone="neutral" />} title="Licenças" description="Bibliotecas de código aberto usadas no app" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
          </Pressable>
        </Box>
        <Pressable accessibilityRole="button" onPress={() => router.push('/excluir-conta' as never)} className="rounded-2xl border border-border bg-card px-5 hover:bg-muted active:bg-muted">
          <ListItem media={<IconTile icon={Trash2} tone="out" />} title="Excluir minha conta" description="Veja o que será apagado antes de decidir" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
        </Pressable>
      </VStack>
    </InnerScreen>
  );
}
