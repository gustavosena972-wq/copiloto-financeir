> **Atual (dezembro de 2026):** o app novo vende assinaturas com renovação automática, `zelo_pessoal` e `zelo_familia`, cada uma com os planos `mensal` e `anual`. Preços e passo a passo em `mobile-expo/loja/FICHA-DA-LOJA.md`. O texto abaixo é o histórico da versão 1.

# Teste grátis de 7 dias e assinatura

## O que a versão 1.0.40 faz
- Todo responsável (papel `dono`) sem acesso pago tem **7 dias de teste** contados a partir da criação da conta. O servidor aplica a mesma regra em `private.em_teste_gratis()` (migração `20261221024857`), então sair e criar outra família não reinicia o teste.
- Durante o teste (desde a migração `20261224010000`): tudo liberado para a família inteira, até 6 pessoas, contando da criação da conta do responsável. "Baixar meus dados" (LGPD) continua disponível.
- Ao fim do teste o app fica em **somente leitura**: os dados são preservados e um aviso convida a assinar. No servidor, `private.eh_membro()` continua liberando a leitura da própria família, e as gravações dependem de `private.pode_editar()`, que exige acesso ativo.
- Quem passa do limite do plano (ex.: 4 pessoas no plano Pessoal) continua vendo tudo, mas não anota: `private.cabe_no_plano()`. O responsável e quem entrou primeiro têm a vez.
- Quem já usa o app sozinho entra em uma família por `entrar_na_familia()`, levando o que anotou ou deixando guardado para quando sair.
- Testadores internos e administradores não são afetados.

## Limitações conhecidas (importante)
- Enquanto `modo_teste_gratuito` estiver ligado em `private.app_flags`, o servidor libera tudo para todos, inclusive gravação depois do teste. O bloqueio real de leitura e escrita só vale depois de desligar essa chave.
- O cadastro não exige e-mail: quem criar contas novas pode repetir o teste.
- Os produtos do Google Play continuam **compras avulsas de 30 dias**. A Play só oferece período de teste em **assinaturas**.

## Caminho recomendado para produção
1. Criar no Play Console três assinaturas (Pro, Max, Ultra) com oferta de **7 dias grátis**. O titular adulto da conta faz isso.
2. Trocar `ProductType.INAPP` por `SUBS` no `MainActivity.kt` e validar `purchases.subscriptionsv2` no servidor.
3. Passar a aprovação manual para exceção e receber notificações em tempo real do Google (RTDN) para renovação e reembolso.
4. Só então remover o teste local e confiar no controle de elegibilidade do Google.

## Planos (a partir da 1.0.40)
- **Pessoal** (até 2 pessoas, R$ 23,90 / 30 dias; mantém as 2 vagas já vendidas no Pro): lançamentos, categorias, cartões, metas, visão do ano, importação e exportação.
- **Família** (até 6 pessoas, R$ 35,90 / 30 dias): tudo do Pessoal, mais convites, relatórios anuais, histórico patrimonial e simulador.
- Os IDs internos e do Google Play não mudaram: Pessoal = `copiloto_pro_30d` (`pro`), Família = `copiloto_max_30d` (`max`).
- Contas que já tinham **Ultra** continuam válidas e aparecem como "Família" (sem limite de membros), mas o Ultra não é mais vendido. O produto `copiloto_ultra_30d` pode ser desativado no Play Console quando não houver mais assinantes.
- Os preços finais vêm do Play Console; os valores acima são os planejados.

## Itens do teste não aplicados
- Limite de 2 cartões: o app não tem tela de criação de cartões, então não há onde aplicar.
- Limite diário do Tamanduá: sem efeito, pois o assistente foi removido.
