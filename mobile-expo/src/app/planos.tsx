import { Check, Crown } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';

import { Buddy } from '@/components/app/buddy';
import { ErrorBox, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { billingAvailable, buy, Plan, PLANS, recoverPurchases, storePrices } from '@/lib/billing';
import { isDemo } from '@/lib/mode';
import { queryClient, useAccess } from '@/lib/queries';
import { reais } from '@/lib/stats';

const dateBr = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

export default function PlansScreen() {
  const access = useAccess();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const canBuy = billingAvailable && !isDemo();

  useEffect(() => {
    if (!canBuy) return;
    storePrices().then(found => { setPrices(found); setLoaded(true); }).catch(() => setError('Não foi possível carregar os preços do Google Play. Tente de novo em instantes.'));
  }, [canBuy]);

  async function purchase(plan: Plan) {
    if (!access.data) return;
    setError(null); setMsg(null); setBusy(plan.key);
    try {
      const r = await buy(plan, access.data);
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
      setMsg(n ? 'Compra conferida. Seu acesso foi atualizado.' : 'Nenhuma compra pendente encontrada.');
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }

  const a = access.data;
  const status = !a ? '' : a.state === 'paid' ? `Plano ativo até ${a.until ? dateBr(a.until) : '—'}`
    : a.state === 'trial' ? `Teste grátis: ${a.daysLeft} ${a.daysLeft === 1 ? 'dia restante' : 'dias restantes'}`
    : a.state === 'free' ? 'Acesso liberado pela equipe' : a.until ? `Seu plano terminou em ${dateBr(a.until)}` : 'Seus 7 dias grátis terminaram';

  return (
    <InnerScreen title="Planos" fallback="/mais" loading={access.isLoading} error={access.error}>
      <VStack className="gap-4">
        <HStack className="items-center gap-3 rounded-2xl bg-secondary p-4">
          {a?.state === 'ended' ? <Buddy size={64} mood="moeda" quiet /> : <Icon as={Crown} size="lg" className="text-primary" />}
          <VStack className="flex-1">
            <Text bold className="text-foreground">{status}</Text>
            <Text size="sm" className="text-muted-foreground">{a?.state === 'ended' ? 'Está tudo guardado. Escolha um plano para continuar anotando.' : 'Cada pagamento vale 30 dias e não renova sozinho.'}</Text>
          </VStack>
        </HStack>

        {PLANS.map(plan => {
          const current = a?.state === 'paid' && a.plan === plan.key;
          return (
            <FormCard key={plan.key}>
              <HStack className="items-end justify-between">
                <VStack>
                  <Text bold size="lg" className="text-foreground">{plan.name}</Text>
                  <Text size="sm" className="text-muted-foreground">{plan.people}</Text>
                </VStack>
                <Text bold size="xl" className="text-foreground">{prices[plan.product] ?? reais(plan.price)}<Text size="xs" className="text-muted-foreground"> /30 dias</Text></Text>
              </HStack>
              <VStack className="gap-2">
                {plan.perks.map(p => (
                  <HStack key={p} className="items-center gap-2">
                    <Icon as={Check} size="sm" className="text-primary" />
                    <Text size="sm" className="flex-1 text-foreground">{p}</Text>
                  </HStack>
                ))}
              </VStack>
              {canBuy && prices[plan.product] ? (
                <PrimaryButton label={current || (a?.state === 'ended' && a.until) ? `Renovar ${plan.name}` : `Assinar ${plan.name}`} variant={plan.key === 'max' ? 'default' : 'outline'}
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
        ) : (
          <PrimaryButton variant="outline" label="Já paguei e não liberou" onPress={restore} busy={busy === 'restore'} />
        )}
        {canBuy && loaded && !Object.keys(prices).length ? <Notice message="Os planos ainda não estão à venda no Google Play. Nada será cobrado." /> : null}
        <Notice message={msg} />
        <ErrorBox message={error} />
        <Text size="xs" className="text-center text-muted-foreground">Pagamento processado pelo Google Play. Sem renovação automática. Você pode desistir em até 7 dias e receber o valor de volta.</Text>
      </VStack>
    </InnerScreen>
  );
}
