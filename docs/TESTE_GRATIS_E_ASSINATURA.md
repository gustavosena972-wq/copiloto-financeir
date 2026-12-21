# Teste grátis de 7 dias e assinatura

## O que a versão 1.0.40 faz
- Todo responsável (papel `dono`) sem acesso pago tem **7 dias de teste** contados a partir de `membros.criado_em`.
- Durante o teste: lançamentos, categorias, importação, metas (até 3) e 1 pessoa. Ficam bloqueados: convidar membros, exportar Excel/CSV e os recursos Ultra. "Baixar meus dados" (LGPD) continua disponível.
- Ao fim do teste o app fica em **somente leitura**: os dados são preservados e um aviso convida a assinar.
- Membros convidados de uma família sem acesso pago continuam vendo a tela "Aguardando aprovação".
- Testadores internos e administradores não são afetados.

## Limitações conhecidas (importante)
- O teste é **aplicado só no cliente**. Não há regra equivalente no banco/RLS, e o cadastro não exige e-mail. Quem criar contas novas pode repetir o teste.
- Os produtos do Google Play continuam **compras avulsas de 30 dias**. A Play só oferece período de teste em **assinaturas**.

## Caminho recomendado para produção
1. Criar no Play Console três assinaturas (Pro, Max, Ultra) com oferta de **7 dias grátis**. O titular adulto da conta faz isso.
2. Trocar `ProductType.INAPP` por `SUBS` no `MainActivity.kt` e validar `purchases.subscriptionsv2` no servidor.
3. Passar a aprovação manual para exceção e receber notificações em tempo real do Google (RTDN) para renovação e reembolso.
4. Só então remover o teste local e confiar no controle de elegibilidade do Google.
