// Turning the bank notices on: what is read is said before anything is asked of the person.
import React, { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { Buddy } from '@/components/app/buddy';
import { DeleteButton, FormCard, PrimaryButton, Switch } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { toast } from '@/components/app/toast';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useBankNotices } from '@/lib/bank-notices';
import { openNoticeAccess, refreshNotices, rememberAnswer, setNoticeBanks } from '@/lib/bank-source';
import { BANKS, bankName } from '@/lib/banks';
import { supportUrl } from '@/lib/config';
import { isDemo } from '@/lib/mode';

export default function BankNoticesScreen() {
  const { me, on, access, packages, installed, known } = useBankNotices();
  const [picked, setPicked] = useState<string[] | null>(null);
  useEffect(() => {
    const look = () => { void refreshNotices(); };
    look();
    const s = AppState.addEventListener('change', a => { if (a === 'active') look(); }); // back from the phone's settings
    return () => s.remove();
  }, []);

  const chosen = on ? packages : picked ?? installed;
  const toggle = (pkg: string, yes: boolean) => {
    const next = yes ? [...chosen, pkg] : chosen.filter(p => p !== pkg);
    if (on && me) setNoticeBanks(me, next); else setPicked(next);
  };
  function turnOn() {
    setNoticeBanks(me!, chosen);
    if (!access) openNoticeAccess();
  }
  const others = BANKS.filter(b => !installed.includes(b.pkg)).map(b => b.name);
  const help = supportUrl();
  const direct = Object.entries(known).filter(([, k]) => k.direct);
  const waiting = on && !access;

  return (
    <InnerScreen title="Avisos do banco" fallback="/mais" loading={!me}
      footer={!on ? (installed.length ? <PrimaryButton label="Concordar e ativar" onPress={() => (chosen.length ? turnOn() : toast('Escolha pelo menos um banco', undefined, true))} /> : undefined)
        : waiting ? <PrimaryButton label="Permitir no celular" onPress={openNoticeAccess} /> : undefined}
    >
      <VStack className="gap-6">
        <HStack className="items-center gap-4 rounded-2xl border border-border bg-card p-5">
          <Buddy size={64} mood={on && access ? 'moeda' : 'oi'} quiet />
          <VStack className="min-w-0 flex-1">
            <Text bold className="text-foreground">{on && access ? 'Ligado' : waiting ? 'Falta permitir no celular' : 'O banco avisa, eu pergunto'}</Text>
            <Text size="sm" className="text-muted-foreground">
              {on && access ? 'Quando o banco avisar, eu te pergunto o que foi.' : waiting ? 'Toque em Permitir no celular, ligue o Zelo na lista e volte.' : 'Chegou uma compra ou um Pix? Eu leio o aviso, pergunto o que foi e anoto.'}
            </Text>
          </VStack>
        </HStack>

        {!(on && access) ? (
          <FormCard title="Antes de ativar">
            <Text className="text-foreground">O Zelo vai ler as notificações dos bancos que você escolher, mesmo com o app fechado, para saber o valor, o nome e a data.</Text>
            <Text className="text-foreground">O texto do aviso fica só neste celular e é apagado depois que você responde. Só o que você anotar vai para a sua conta do Zelo.</Text>
            <Text className="text-foreground">O Android vai avisar que o app poderá ler todas as notificações, porque essa permissão é uma só. O Zelo descarta na hora o que não for dos bancos escolhidos.</Text>
            <Text className="text-foreground">O Zelo não entra no banco, não vê sua senha e não mexe no seu dinheiro.</Text>
          </FormCard>
        ) : null}

        <FormCard title="Quais bancos?">
          {installed.map((pkg, i) => (
            <HStack key={pkg} className={`items-center justify-between gap-3 ${i ? 'border-t border-border pt-4' : ''}`}>
              <Text className="text-foreground">{bankName(pkg)}</Text>
              <Switch on={chosen.includes(pkg)} onChange={v => toggle(pkg, v)} label={bankName(pkg)} />
            </HStack>
          ))}
          {installed.length ? null : <Text className="text-muted-foreground">Não encontrei nenhum app de banco neste celular.</Text>}
        </FormCard>

        <FormCard title={`Entendo ${BANKS.length} apps de banco`}>
          <Text size="sm" className="text-muted-foreground">Acima aparecem os que estão neste celular. Se você instalar outro, ele entra na lista: {others.join(', ')}.</Text>
          {help ? <PrimaryButton variant="outline" label="Meu banco não está aqui" onPress={() => { void Linking.openURL(help); }} /> : null}
        </FormCard>

        {direct.length ? (
          <FormCard title="Anoto sem perguntar">
            {direct.map(([key, k], i) => (
              <HStack key={key} className={`items-center justify-between gap-3 ${i ? 'border-t border-border pt-4' : ''}`}>
                <Text className="min-w-0 flex-1 text-foreground" numberOfLines={1}>{key.slice(key.indexOf(':') + 1).replace(/(^|\s)\S/g, c => c.toUpperCase())}</Text>
                <Switch on onChange={() => rememberAnswer(key, k.answer, false, k.title)} label={`Anotar direto ${key.slice(key.indexOf(':') + 1)}`} />
              </HStack>
            ))}
          </FormCard>
        ) : null}

        {isDemo() ? <Text size="sm" className="px-1 text-muted-foreground">Esta é a demonstração: os avisos são de exemplo.</Text> : null}
        {on ? <DeleteButton label="Desligar e apagar os avisos" confirm="Toque de novo para desligar" onConfirm={() => { setNoticeBanks(me!, []); setPicked([]); toast('Desligado. Os avisos foram apagados.'); }} /> : null}
      </VStack>
    </InnerScreen>
  );
}
