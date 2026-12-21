import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import React, { useState } from 'react';
import { Linking } from 'react-native';

import { RecoveryCode } from '@/components/app/auth-parts';
import { ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { linkFamily, normalizeUsername, signUp } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { check, signupSchema } from '@/lib/schemas';

function Tick({ on, onPress, children }: { on: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={onPress} className="flex-row items-start gap-3 py-1">
      <Box className={`mt-0.5 h-5 w-5 items-center justify-center rounded-md border ${on ? 'border-primary bg-primary' : 'border-border bg-card'}`}>
        {on ? <Icon as={Check} size="2xs" className="text-primary-foreground" /> : null}
      </Box>
      <Text size="sm" className="flex-1 text-foreground">{children}</Text>
    </Pressable>
  );
}

export default function SignUpScreen() {
  const [nome, setNome] = useState('');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [termos, setTermos] = useState(false);
  const [idade, setIdade] = useState<'adulto' | 'autorizado' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [convite, setConvite] = useState('');
  const [familyError, setFamilyError] = useState<string | null>(null);

  async function link(invite: string) {
    setBusy(true);
    const problem = await linkFamily(nome, invite).catch(() => 'Sem conexão. Tente de novo.');
    setBusy(false);
    setFamilyError(problem);
  }

  async function submit() {
    setError(null);
    const v = check(signupSchema, { nome, usuario: normalizeUsername(usuario), senha, confirmar, termos, idade } as never);
    if (!v.ok) { setError(v.error); return; }
    setBusy(true);
    const r = await signUp({ nome, usuario: normalizeUsername(usuario), senha, convite, adulto: idade === 'adulto' });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setFamilyError(r.familyError);
    setCode(r.recoveryCode);
  }

  if (code !== null) {
    return (
      <InnerScreen title="Conta criada" fallback="/" footer={familyError ? undefined : <PrimaryButton label="Já guardei, começar" onPress={() => router.replace('/inicio')} />}>
        <VStack className="gap-4 pt-2">
          <Text className="text-muted-foreground">{convite.trim() ? 'Bem-vindo! Sua conta foi criada.' : 'Bem-vindo! Seus 7 dias grátis começaram hoje.'}</Text>
          {code ? <RecoveryCode code={code} /> : null}
          {familyError ? (
            <FormCard title="Falta um passo">
              <ErrorBox message={familyError} />
              <Field label="Código do convite" value={convite} onChangeText={setConvite} autoCapitalize="characters" autoCorrect={false} />
              {convite.trim() ? <PrimaryButton label="Entrar com o código" onPress={() => link(convite)} busy={busy} /> : null}
              <PrimaryButton variant="outline" label="Criar meu próprio orçamento" onPress={() => { setConvite(''); link(''); }} busy={busy} />
            </FormCard>
          ) : null}
        </VStack>
      </InnerScreen>
    );
  }

  return (
    <InnerScreen title="Criar conta" fallback="/" footer={<PrimaryButton label="Criar conta" onPress={submit} busy={busy} />}>
      <VStack className="gap-4 pt-2">
        <Text className="text-muted-foreground">Leva menos de um minuto. Você não precisa de e-mail nem de cartão.</Text>
        <FormCard>
          <Field label="Seu nome" value={nome} onChangeText={setNome} placeholder="Como quer ser chamado" maxLength={80} />
          <Field
            label="Usuário" value={usuario} onChangeText={setUsuario} placeholder="ex.: maria.silva" autoCapitalize="none" autoCorrect={false}
            help={usuario ? `Você vai entrar como: ${normalizeUsername(usuario) || '—'}` : 'Letras, números, ponto, hífen ou underline.'}
          />
        </FormCard>
        <FormCard>
          <Field label="Senha" value={senha} onChangeText={setSenha} placeholder="Pelo menos 8 caracteres" secureTextEntry textContentType="newPassword" />
          <Field label="Confirmar senha" value={confirmar} onChangeText={setConfirmar} placeholder="Repita a senha" secureTextEntry textContentType="newPassword" />
          <Text size="xs" className="text-muted-foreground">Senhas que já vazaram na internet são recusadas, para proteger sua conta.</Text>
        </FormCard>
        <FormCard>
          <Field label="Código de convite (opcional)" value={convite} onChangeText={setConvite} autoCapitalize="characters" autoCorrect={false}
            help="Só se alguém da família já usa o app e te enviou um código." />
        </FormCard>
        <VStack className="gap-2 px-1">
          <Tick on={termos} onPress={() => setTermos(v => !v)}>Li e aceito os Termos de uso e a Política de Privacidade.</Tick>
          <HStack className="gap-5 pb-1 pl-8">
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`${SITE_URL}/termos.html`)} className="py-1"><Text size="sm" bold className="text-primary">Ler os Termos</Text></Pressable>
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(`${SITE_URL}/privacidade.html`)} className="py-1"><Text size="sm" bold className="text-primary">Ler a Política</Text></Pressable>
          </HStack>
          <Tick on={idade === 'adulto'} onPress={() => setIdade('adulto')}>Tenho 18 anos ou mais.</Tick>
          <Tick on={idade === 'autorizado'} onPress={() => setIdade('autorizado')}>Tenho menos de 18 anos e meus pais ou responsável autorizaram.</Tick>
        </VStack>
        <ErrorBox message={error} />
        <HStack className="justify-center">
          <Pressable onPress={() => router.replace('/')} className="py-2">
            <Text size="sm" className="text-muted-foreground">Já tenho conta. <Text size="sm" bold className="text-primary">Entrar</Text></Text>
          </Pressable>
        </HStack>
      </VStack>
    </InnerScreen>
  );
}
