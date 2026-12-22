import { ShieldCheck, ShieldOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { SvgXml } from 'react-native-svg';

import { ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { mfaDisable, mfaStart, mfaStatus, mfaVerify } from '@/lib/auth';
import { isDemo } from '@/lib/mode';

type Setup = { factorId: string; qrSvg: string; secret: string };

export default function SecurityScreen() {
  const demo = isDemo();
  const [status, setStatus] = useState<{ enabled: boolean; factorId: string | null } | null>(demo ? { enabled: false, factorId: null } : null);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const refresh = () => mfaStatus().then(setStatus).catch(e => setError(e.message));
  useEffect(() => { if (!demo) refresh(); }, [demo]);

  async function start() {
    setError(null); setDone(null);
    if (demo) { setError('Na demonstração não há conta real. Crie sua conta para ativar.'); return; }
    setBusy(true);
    try { setSetup(await mfaStart()); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  async function confirm() {
    if (!setup) return;
    setError(null); setBusy(true);
    const problem = await mfaVerify(setup.factorId, code);
    setBusy(false);
    if (problem) { setError(problem); return; }
    setSetup(null); setCode(''); setDone('Verificação em duas etapas ativada. No próximo login, o app vai pedir o código.');
    refresh();
  }
  async function disable() {
    if (!status?.factorId) return;
    setError(null); setBusy(true);
    const problem = await mfaDisable(status.factorId);
    setBusy(false);
    if (problem) { setError(problem); return; }
    setDone('Verificação em duas etapas desativada.');
    refresh();
  }

  return (
    <InnerScreen title="Segurança" fallback="/perfil" loading={!status && !error}>
      <VStack className="gap-4 pt-2">
        <FormCard>
          <HStack className="items-center gap-3">
            <IconTile icon={status?.enabled ? ShieldCheck : ShieldOff} tone={status?.enabled ? 'in' : 'neutral'} />
            <VStack className="flex-1">
              <Text bold className="text-foreground">Verificação em duas etapas</Text>
              <Text size="sm" className="text-muted-foreground">{status?.enabled ? 'Ativada' : 'Desativada'} · opcional</Text>
            </VStack>
          </HStack>
          <Text size="sm" className="text-muted-foreground">
            Além da senha, o app pede um código de 6 números que muda a cada 30 segundos, gerado por um app autenticador
            (Google Authenticator, Microsoft Authenticator ou outro).
          </Text>
          {!setup ? (
            status?.enabled
              ? <PrimaryButton variant="destructive" label="Desativar" onPress={disable} busy={busy} />
              : <PrimaryButton label="Ativar" onPress={start} busy={busy} />
          ) : null}
        </FormCard>

        {setup ? (
          <FormCard title="1. Leia o QR code no app autenticador">
            <Box className="items-center rounded-xl bg-white p-3">
              <SvgXml xml={setup.qrSvg} width={190} height={190} />
            </Box>
            <Text size="xs" className="text-muted-foreground">Ou digite esta chave no app:</Text>
            <Text selectable size="sm" bold className="text-foreground">{setup.secret}</Text>
            <Text size="sm" bold className="text-foreground">2. Digite o código que aparece</Text>
            <Field label="Código de 6 números" value={code} onChangeText={setCode} placeholder="000000" keyboardType="number-pad" maxLength={7} />
            <PrimaryButton label="Confirmar e ativar" onPress={confirm} busy={busy} />
          </FormCard>
        ) : null}

        <ErrorBox message={error} />
        <Notice message={done} />

        <FormCard title="Como protegemos seus dados">
          <Text size="sm" className="text-muted-foreground">• Senhas guardadas só como hash (nunca em texto), e senhas vazadas são recusadas.</Text>
          <Text size="sm" className="text-muted-foreground">• Cada família só enxerga os próprios dados (regras de acesso no banco).</Text>
          <Text size="sm" className="text-muted-foreground">• Conexão sempre criptografada (HTTPS) e alterações registradas em histórico.</Text>
        </FormCard>
      </VStack>
    </InnerScreen>
  );
}
