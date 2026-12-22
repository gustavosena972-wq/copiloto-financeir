import React, { useEffect, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { Buddy } from '@/components/app/buddy';
import { ChipPick, FormCard, PrimaryButton, Switch } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { isDemo } from '@/lib/mode';
import { askPermission, canNotify, notifyPermission, type PermissionState } from '@/lib/notify';
import { savePrefs } from '@/lib/reminder-prefs';
import type { ReminderPrefs } from '@/lib/reminders';
import { dayLabel, isoOf } from '@/lib/stats';
import { OFFERS_READY } from '@/lib/config';
import { usePlannedReminders } from '@/lib/zelo';

const KINDS: { key: 'contas' | 'conferir' | 'mes' | 'plano' | 'promo'; title: string; help: string }[] = [
  { key: 'contas', title: 'Contas para pagar', help: 'Um dia antes e no dia' },
  { key: 'conferir', title: 'Vamos conferir?', help: 'Se você passar 3 dias sem abrir o app' },
  { key: 'mes', title: 'Resumo do mês', help: 'No dia 1º, como foi o mês que acabou' },
  { key: 'plano', title: 'Fim do teste ou do plano', help: 'Quando faltarem 3 dias e 1 dia' },
  { key: 'promo', title: 'Promoções', help: 'Quando os planos tiverem desconto' },
];
const HOURS = [{ key: '9', label: 'Manhã, 9h' }, { key: '13', label: 'Tarde, 13h' }, { key: '19', label: 'Noite, 19h' }] as const;

export default function RemindersScreen() {
  const { prefs, list } = usePlannedReminders();
  const [permission, setPermission] = useState<PermissionState | null>(null);
  useEffect(() => {
    const look = () => { notifyPermission().then(setPermission).catch(() => setPermission('ask')); };
    look();
    const s = AppState.addEventListener('change', a => { if (a === 'active') look(); }); // back from the phone's settings
    return () => s.remove();
  }, []);

  async function toggle(on: boolean) {
    if (!on) { savePrefs({ on: false, asked: true }); return; }
    const p = await askPermission();
    setPermission(p);
    savePrefs({ on: p === 'granted', asked: true });
  }

  const on = !!prefs?.on && permission === 'granted';
  const preview = !canNotify || isDemo();
  return (
    <InnerScreen title="Lembretes" fallback="/mais" loading={!prefs || permission === null}>
      {prefs ? (
        <VStack className="gap-6">
          <HStack className="items-center gap-4 rounded-2xl border border-border bg-card p-5">
            <Buddy size={64} mood="oi" quiet />
            <VStack className="min-w-0 flex-1">
              <Text bold className="text-foreground">Avisos no celular</Text>
              <Text size="sm" className="text-muted-foreground">{on ? 'Ligados. O Zelo te avisa na hora certa.' : 'O Zelo te avisa mesmo com o app fechado.'}</Text>
            </VStack>
            <Switch on={on} onChange={toggle} label="Avisos no celular" />
          </HStack>

          {permission === 'denied' ? (
            <FormCard>
              <Text className="text-foreground">As notificações do Zelo estão desligadas no seu celular. Ligue nas configurações para receber.</Text>
              <PrimaryButton label="Abrir configurações" onPress={() => { void Linking.openSettings(); }} />
            </FormCard>
          ) : null}
          {preview ? <Text size="sm" className="px-1 text-muted-foreground">Esta é a demonstração: nada é enviado. Entre com sua conta no app Android para receber.</Text> : null}

          {on ? (
            <>
              <FormCard title="O que avisar">
                {KINDS.filter(k => OFFERS_READY || k.key !== 'promo').map((k, i) => (
                  <HStack key={k.key} className={`items-center gap-3 ${i ? 'border-t border-border pt-4' : ''}`}>
                    <VStack className="min-w-0 flex-1">
                      <Text className="text-foreground">{k.title}</Text>
                      <Text size="sm" className="text-muted-foreground">{k.help}</Text>
                    </VStack>
                    <Switch on={prefs[k.key]} onChange={v => savePrefs({ [k.key]: v } as Partial<ReminderPrefs>)} label={k.title} />
                  </HStack>
                ))}
              </FormCard>
              {prefs.contas ? (
                <FormCard title="Que horas avisar das contas?">
                  <ChipPick allowNone={false} value={String(prefs.hour) as '9' | '13' | '19'} onChange={v => v && savePrefs({ hour: Number(v) })} options={[...HOURS]} />
                </FormCard>
              ) : null}
              <FormCard title="Próximos avisos">
                {(list ?? []).slice(0, 5).map((r, i) => (
                  <VStack key={r.id} className={`gap-0.5 ${i ? 'border-t border-border pt-4' : ''}`}>
                    <Text bold className="text-foreground">{r.title}</Text>
                    <Text size="sm" className="text-foreground">{r.body}</Text>
                    <Text size="sm" className="text-muted-foreground">{dayLabel(isoOf(r.at)).replace(/^./, c => c.toUpperCase())}, perto das {r.at.getHours()}h</Text>
                  </VStack>
                ))}
                {list?.length ? null : <Text className="text-muted-foreground">Nenhum por enquanto.</Text>}
              </FormCard>
              <Text size="sm" className="px-1 text-muted-foreground">Os avisos nunca mostram valores, porque aparecem na tela bloqueada.</Text>
            </>
          ) : null}
        </VStack>
      ) : null}
    </InnerScreen>
  );
}
