import { router } from 'expo-router';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Brand, RecoveryCodeScreen } from '@/components/app/auth-parts';
import { Chip, ErrorBox, Field, PrimaryButton } from '@/components/app/form';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField, InputSlot } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { APP_NAME } from '@/lib/config';
import { mfaLogin, needsSecondFactor, signIn, signOut } from '@/lib/auth';
import { isDemo, setDemo } from '@/lib/mode';
import { usePhoneAccounts } from '@/lib/phone-accounts';
import { resetDemo } from '@/lib/repo-demo';
import { queryClient } from '@/lib/queries';
import { supabase } from '@/lib/supabase';

type Step = 'senha' | 'mfa' | 'codigo';

export default function LoginScreen() {
  const [user, setUser] = useState('');
  const known = usePhoneAccounts();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [code, setCode] = useState('');
  const [step, setStep] = useState<Step>('senha');
  const [recovery, setRecovery] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemo()) { router.replace('/inicio'); return; }
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) return;
      if (await needsSecondFactor()) setStep('mfa'); else router.replace('/inicio');
    });
  }, []);

  async function submit() {
    setError(null);
    if (!user.trim() || !password) { setError('Preencha seu usuário e sua senha.'); return; }
    setBusy(true);
    const r = await signIn(user, password);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setPassword('');
    if (r.needsMfa) { setRecovery(r.recoveryCode ?? null); setStep('mfa'); return; }
    if (r.recoveryCode) { setRecovery(r.recoveryCode); setStep('codigo'); return; }
    router.replace('/inicio');
  }

  async function submitCode() {
    setError(null);
    if (code.replace(/\D/g, '').length !== 6) { setError('Digite os 6 números do app autenticador.'); return; }
    setBusy(true);
    const problem = await mfaLogin(code);
    setBusy(false);
    if (problem) { setError(problem); return; }
    if (recovery) { setStep('codigo'); return; }
    router.replace('/inicio');
  }

  const demo = () => { resetDemo(); setDemo(true); queryClient.clear(); router.replace('/inicio'); };

  if (step === 'codigo') {
    return (
      <RecoveryCodeScreen title="Falta um passo" code={recovery ?? ''} action="Continuar" onDone={() => router.replace('/inicio')}
        intro="Sua conta ainda não tinha um código de recuperação. Este é o seu." />
    );
  }

  return (
    <SafeAreaView style={{ flex: 1 }} className="bg-background">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <VStack className="flex-1 px-6 pb-8 pt-16">
            {step === 'senha' ? (
              <>
                <Brand title={APP_NAME} subtitle="Seu dinheiro organizado, sozinho ou em família." />
                <VStack className="mt-10 gap-4">
                  {known.length ? (
                    <VStack className="gap-2">
                      <Text size="sm" className="font-medium text-foreground">Contas neste celular</Text>
                      <HStack className="flex-wrap gap-2">
                        {known.map(u => <Chip key={u} label={u} on={user === u} onPress={() => { setUser(user === u ? '' : u); setPassword(''); setError(null); }} />)}
                      </HStack>
                    </VStack>
                  ) : null}
                  <Field label="Usuário" value={user} onChangeText={setUser} placeholder="Seu usuário" autoCapitalize="none" autoCorrect={false} textContentType="username" />
                  <VStack className="gap-2">
                    <Text size="sm" className="font-medium text-foreground">Senha</Text>
                    <Input className="h-12 rounded-xl bg-card">
                      <InputField aria-label="Senha" value={password} onChangeText={setPassword} placeholder="Sua senha" secureTextEntry={!show} textContentType="password" onSubmitEditing={submit} />
                      <InputSlot className="pr-3" onPress={() => setShow(s => !s)} accessibilityLabel={show ? 'Esconder senha' : 'Mostrar senha'}>
                        <Icon as={show ? EyeOff : Eye} size="lg" className="text-muted-foreground" />
                      </InputSlot>
                    </Input>
                  </VStack>
                  <ErrorBox message={error} />
                  <PrimaryButton label="Entrar" onPress={submit} busy={busy} />
                  <Pressable onPress={() => router.push('/recuperar')} className={`${LINK} items-center py-2`}>
                    <Text size="sm" bold className="text-primary">Esqueci minha senha</Text>
                  </Pressable>
                </VStack>
                <Box className="min-h-8 flex-1" />
                <VStack className="items-center gap-3">
                  <Text size="sm" className="text-muted-foreground">Ainda não tem conta? Comece com 7 dias grátis.</Text>
                  <PrimaryButton variant="outline" label="Criar conta" onPress={() => router.push('/cadastro')} />
                  <Pressable onPress={demo} className={`${LINK} py-1`}>
                    <Text size="sm" className="text-muted-foreground underline">Ver demonstração sem conta</Text>
                  </Pressable>
                  <Text size="xs" className="text-muted-foreground">Para maiores de 18 anos</Text>
                </VStack>
              </>
            ) : step === 'mfa' ? (
              <VStack className="gap-6">
                <Box className="h-14 w-14 items-center justify-center rounded-2xl bg-secondary">
                  <Icon as={ShieldCheck} size="xl" className="text-primary" />
                </Box>
                <VStack className="gap-2">
                  <Text size="2xl" bold className="text-foreground">Verificação em duas etapas</Text>
                  <Text className="text-muted-foreground">Abra seu app autenticador e digite o código de 6 números do Zelo.</Text>
                </VStack>
                <Field label="Código" value={code} onChangeText={setCode} placeholder="000000" keyboardType="number-pad" maxLength={7} onSubmitEditing={submitCode} />
                <ErrorBox message={error} />
                <PrimaryButton label="Confirmar" onPress={submitCode} busy={busy} />
                <Pressable onPress={async () => { await signOut(() => queryClient.clear()); setStep('senha'); setCode(''); }} className={`${LINK} items-center py-2`}>
                  <Text size="sm" className="text-muted-foreground">Entrar com outra conta</Text>
                </Pressable>
              </VStack>
            ) : null}
          </VStack>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
