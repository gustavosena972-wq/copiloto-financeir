import { Check, Crown } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Linking } from 'react-native';

import { Buddy } from '@/components/app/buddy';
import { ErrorBox, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { SegmentedTabs } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { billingAvailable, type Cycle, MANAGE_URL, offerKey, type Offers, type Plan, PLANS, recoverPurchases, storeOffers, subscribe } from '@/lib/billing';
import { SITE_URL } from '@/lib/config';
import { isDemo } from '@/lib/mode';
import { yearly } from '@/lib/plans';
import { queryClient, useAccess } from '@/lib/queries';
import { reais } from '@/lib/stats';

const dateBr = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');
const CYCLES = [{ key: 'anual', label: 'Por ano' }, { key: 'mensal', label: 'Por mês' }] as const;

export default function PlansScreen() {
  const access = useAccess();
  const [cycle, setCycle] = useState<Cycle>('anual');
  const [offers, setOffers] = useState<Offers>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const canBuy = billingAvailable && !isDemo();

  useEffect(() => {
    if (!canBuy) return;
    storeOffers().then(found => { setOffers(found); setLoaded(true); }).catch(() => setError('Não foi possível carregar os preços do Google Play. Tente de novo em instantes.'));
  }, [canBuy]);

  async function purchase(plan: Plan) {
    const offer = offers[offerKey(plan, cycle)];
    if (!access.data || !offer) return;
    setError(null); setMsg(null); setBusy(plan.key);
    try {
      const r = await subscribe(plan, offer, access.data);
      await queryClient.invalidateQueries();
      setMsg(r.status === 'aprovado'
        ? `Plano ${plan.name} ativado${r.until ? ` até ${dateBr(r.until)}` : ''}. Obrigado!`
        : 'Pagamento em processamento. Quando o Google confirmar, volte aqui e toque em “Já paguei e não liberou”.');
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }
  async function restore() {
    setError(null); setMsg(null); setBusy('restore');
    try {
      const n = await recoverPurchases();
      await queryClient.invalidateQueries();
      setMsg(n ? 'Assinatura conferida. Seu acesso foi atualizado.' : 'Nenhuma assinatura encontrada nesta conta do Google.');
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }

  const a = access.data;
  const owner = !a || a.role === 'dono';
  const status = !a ? '' : a.state === 'paid' ? `${a.renews ? 'Seu plano renova em' : 'Plano ativo até'} ${a.until ? dateBr(a.until) : '—'}`
    : a.state === 'trial' ? `Teste grátis: ${a.daysLeft} ${a.daysLeft === 1 ? 'dia restante' : 'dias restantes'}`
    : a.state === 'free' ? 'Acesso liberado pela equipe' : a.until ? `Seu plano terminou em ${dateBr(a.until)}` : 'Seus 7 dias grátis terminaram';
  const help = a?.state === 'ended' ? 'Está tudo guardado. Escolha um plano para continuar anotando.'
    : a?.renews ? 'O Zelo avisa antes de cada cobrança.' : a?.state === 'paid' ? 'Não vai ter nova cobrança.' : 'Você só paga se escolher um plano.';

  return (
    <InnerScreen title="Planos" fallback="/mais" loading={access.isLoading} error={access.error}>
      <VStack className="gap-4">
        <HStack className="items-center gap-3 rounded-2xl bg-secondary p-4">
          {a?.state === 'ended' ? <Buddy size={64} mood="moeda" quiet /> : <Icon as={Crown} size="lg" className="text-primary" />}
          <VStack className="flex-1">
            <Text bold className="text-foreground">{status}</Text>
            <Text size="sm" className="text-muted-foreground">{help}</Text>
          </VStack>
        </HStack>

        <SegmentedTabs options={CYCLES} value={cycle} onChange={setCycle} />

        {PLANS.map(plan => {
          const offer = offers[offerKey(plan, cycle)];
          const monthly = offers[offerKey(plan, 'mensal')];
          const total = offer?.label ?? reais(plan.price[cycle]);
          const y = yearly(monthly?.price ?? plan.price.mensal, offer?.price ?? plan.price.anual);
          const current = a?.state === 'paid' && a.renews && a.plan === plan.key && a.yearly === (cycle === 'anual');
          return (
            <FormCard key={plan.key}>
              <VStack className="gap-3">
                <HStack className="items-center justify-between gap-3">
                  <Text bold size="lg" className="text-foreground">{plan.name}</Text>
                  <Text size="sm" className="text-muted-foreground">{plan.people}</Text>
                </HStack>
                <VStack>
                  <Text bold size="3xl" className="text-foreground">{total}<Text size="sm" className="text-muted-foreground"> {cycle === 'anual' ? 'por ano' : 'por mês'}</Text></Text>
                  {cycle === 'anual' && y.saves ? <Text size="sm" className="text-success">{y.saves}% mais barato que pagar por mês{offer && !offer.label.includes('R$') ? '' : ` (dá ${reais(y.perMonth)} por mês)`}</Text> : null}
                </VStack>
              </VStack>
              <VStack className="gap-2">
                {plan.perks.map(p => (
                  <HStack key={p} className="items-center gap-2">
                    <Icon as={Check} size="sm" className="text-primary" />
                    <Text size="sm" className="flex-1 text-foreground">{p}</Text>
                  </HStack>
                ))}
              </VStack>
              {a && plan.key === 'pro' && a.memberCount > 2 ? <Text size="sm" className="text-center text-muted-foreground">Sua família tem {a.memberCount} pessoas. Este plano é para até 2.</Text>
                : current ? <Text bold className="text-center text-success">É o seu plano</Text>
                : canBuy && offer && owner ? (
                  <PrimaryButton label={a?.renews ? `Mudar para ${plan.name}` : `Assinar ${plan.name}`} variant={plan.key === 'max' ? 'default' : 'outline'}
                    onPress={() => purchase(plan)} busy={busy === plan.key} />
                ) : null}
            </FormCard>
          );
        })}

        {!canBuy ? (
          <Box className="rounded-2xl border border-border bg-card p-5">
            <Text size="sm" className="text-muted-foreground">
              {isDemo() ? 'Na demonstração não há cobrança. Entre com sua conta no app Android para assinar.' : 'O pagamento é feito pelo Google Play, no app Android.'}
            </Text>
          </Box>
        ) : !owner ? <Notice message="Quem criou a família escolhe e paga o plano." />
          : <PrimaryButton variant="outline" label="Já paguei e não liberou" onPress={restore} busy={busy === 'restore'} />}
        {a?.renews && owner ? <PrimaryButton variant="outline" label="Cancelar ou gerenciar" onPress={() => { void Linking.openURL(MANAGE_URL); }} /> : null}
        {canBuy && loaded && !Object.keys(offers).length ? <Notice message="Os planos ainda não estão à venda no Google Play. Nada será cobrado." /> : null}
        <Notice message={msg} />
        <ErrorBox message={error} />
        <Text size="sm" className="text-center text-muted-foreground">
          {cycle === 'anual' ? 'O Google Play cobra o valor do ano hoje e renova todo ano.' : 'O Google Play cobra hoje e renova todo mês.'} Cancele quando quiser: você usa até o fim do que já pagou. Desistiu em até 7 dias? Recebe tudo de volta.
        </Text>
        <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(`${SITE_URL}/termos.html`); }} className={`${LINK} items-center py-2`}>
          <Text size="sm" className="text-foreground underline">Ao assinar, você aceita os Termos de Uso</Text>
        </Pressable>
      </VStack>
    </InnerScreen>
  );
}
