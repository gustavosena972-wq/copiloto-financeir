import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Text as RNText } from 'react-native';

import { RecoveryCodeScreen, Tick } from '@/components/app/auth-parts';
import { ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { linkFamily, normalizeUsername, signUp } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { check, signupSchema } from '@/lib/schemas';

/** A legal page, opened from the middle of a sentence. */
function Doc({ page, children }: { page: string; children: string }) {
  return <RNText accessibilityRole="link" onPress={() => { void Linking.openURL(`${SITE_URL}/${page}.html`); }} className="font-semibold text-highlight underline">{children}</RNText>;
}

export default function SignUpScreen() {
  const [nome, setNome] = useState('');
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [termos, setTermos] = useState(false);
  const [maior, setMaior] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [convite, setConvite] = useState('');
  const [invited, setInvited] = useState(false);
  const [familyError, setFamilyError] = useState<string | null>(null);

  async function link(invite: string) {
    setBusy(true);
    const problem = await linkFamily(nome, invite).catch(() => 'Sem conexão. Tente de novo.');
    setBusy(false);
    setFamilyError(problem);
  }

  async function submit() {
    setError(null);
    const v = check(signupSchema, { nome, usuario: normalizeUsername(usuario), senha, confirmar, termos, maior } as never);
    if (!v.ok) { setError(v.error); return; }
    setBusy(true);
    const r = await signUp({ nome, usuario: normalizeUsername(usuario), senha, convite });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setFamilyError(r.familyError);
    setCode(r.recoveryCode);
  }

  if (code !== null) {
    return (
      <RecoveryCodeScreen title="Conta criada" code={code} action="Começar" onDone={() => router.replace('/inicio')}
        intro={convite.trim() ? 'Sua conta está pronta.' : 'Sua conta está pronta. Seus 7 dias grátis começaram hoje.'}>
          {familyError ? (
            <FormCard title="Falta um passo">
              <ErrorBox message={familyError} />
              <Field label="Convite" value={convite} onChangeText={setConvite} autoCapitalize="characters" autoCorrect={false} />
              {convite.trim() ? <PrimaryButton label="Entrar com o convite" onPress={() => link(convite)} busy={busy} /> : null}
              <PrimaryButton variant="outline" label="Usar só para mim" onPress={() => { setConvite(''); link(''); }} busy={busy} />
            </FormCard>
          ) : null}
      </RecoveryCodeScreen>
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
          <Text size="xs" className="text-muted-foreground">No fim, você recebe um código para guardar. Com ele você cria outra senha, se esquecer esta.</Text>
        </FormCard>
        {invited ? (
          <FormCard>
            <Field label="Cole aqui a mensagem que você recebeu" value={convite} onChangeText={setConvite} autoCapitalize="characters" autoCorrect={false} />
          </FormCard>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setInvited(true)} className={`${LINK} min-h-[44px] items-center justify-center`}>
            <Text className="text-foreground underline">Recebi um convite</Text>
          </Pressable>
        )}
        <FormCard>
          <VStack className="gap-1">
            <Tick on={maior} label="Tenho 18 anos ou mais" onPress={() => { setMaior(v => !v); setError(null); }} />
            <Tick on={termos} label="Li e aceito os Termos de Uso e a Política de Privacidade" onPress={() => { setTermos(v => !v); setError(null); }}>
              Li e aceito os <Doc page="termos">Termos de Uso</Doc> e a <Doc page="privacidade">Política de Privacidade</Doc>
            </Tick>
          </VStack>
        </FormCard>
        <ErrorBox message={error} />
        <HStack className="justify-center">
          <Pressable onPress={() => router.replace('/')} className={`${LINK} py-2`}>
            <Text size="sm" className="text-muted-foreground">Já tenho conta. <Text size="sm" bold className="text-primary">Entrar</Text></Text>
          </Pressable>
        </HStack>
      </VStack>
    </InnerScreen>
  );
}
