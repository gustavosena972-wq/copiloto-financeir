# Ficha do Zelo no Google Play

Copie cada campo para o Play Console. As imagens estão nesta pasta.

## Presença na loja → Página principal
- **Nome:** Zelo: finanças da família
- **Descrição curta (até 80):** Seu dinheiro organizado, sozinho ou em família: gastos, limites e metas.
- **Ícone:** `icone-512.png`
- **Imagem de destaque:** `destaque-1024x500.png`
- **Capturas de tela de telefone:** todos os arquivos de `capturas/`
- **Categoria:** Finanças

### Descrição completa
Saiba para onde vai o seu dinheiro e o que ainda falta pagar neste mês. Serve para quem mora só e para a família toda.

O Zelo reúne entradas, gastos, cartões e metas em telas simples.

ANOTAR SEM TRABALHO
• Toque no microfone e fale “mercado 50 ontem”: o Zelo preenche valor, data e categoria
• Ele aprende com o que você já anotou
• Importe o extrato e as categorias já vêm escolhidas

NO DIA A DIA
• Resumo do mês com saldo, entradas, saídas e gráficos
• Transações com categorias, tags, busca e filtros
• Compras parceladas e contas que se repetem todo mês
• Transferências entre contas

CARTEIRA E CARTÕES
• Saldo de cada conta
• Fatura pelo dia de fechamento, com limite disponível

PLANEJAMENTO
• Limite por categoria, com aviso quando estiver perto
• Reserva para imprevistos calculada pelo que você gasta
• Quanto falta pagar e quanto deve sobrar no mês
• Metas com prazo e quanto guardar por mês
• Relatórios do mês, do ano e por categoria
• O Zelo compara o mês com o seu normal e mostra onde economizar
• Lembretes no celular: contas para pagar e fechamento do mês (você liga se quiser)

EM FAMÍLIA
• Cada pessoa com o próprio login, e o app mostra quem anotou cada gasto
• Convite pelo WhatsApp, também para quem já usa o Zelo sozinho
• Contas que só você vê

SEUS DADOS
• Importação de extrato em OFX e CSV
• Backup dos dados quando quiser
• Real, dólar, euro e outras moedas (sem conversão)
• Verificação em duas etapas opcional
• Exclusão da conta dentro do aplicativo

São 7 dias grátis, sem pedir cartão. Depois, você assina por mês ou por ano. A assinatura renova sozinha e você cancela quando quiser na Google Play.

Para maiores de 18 anos.

O aplicativo ajuda na organização e não faz recomendação de investimento. Ele não se conecta ao seu banco nem pede a senha dele.

## Conteúdo do app → Público-alvo (é aqui que fica "18+")
Marque **somente "18 anos ou mais"**. Não marque nenhuma faixa menor.
Se aparecer a opção de restringir o acesso de menores, ative.

## Conteúdo do app → Classificação de conteúdo
Refaça o questionário. Categoria: **Utilitário, produtividade, comunicação ou outro**.
Responda a verdade: o app não tem violência, sexo, linguagem imprópria, drogas nem jogos de azar.
Ele não tem conversa pública entre usuários e não compartilha localização. Ele **tem** compras digitais.
O selo é calculado pelo Google e avalia só o conteúdo, então pode sair "Livre". Isso não muda a regra: o público do app é 18+. Não invente respostas para o selo virar 18.

## Conteúdo do app → Segurança dos dados
- **Coleta:** nome, nome de usuário, informações financeiras digitadas pela pessoa e histórico de compras no app.
- **Microfone:** só quando a pessoa toca em Falar. Quem transforma a voz em texto é o reconhecimento de voz do celular; o Zelo não guarda nem recebe o áudio.
- **Avisos do banco (acesso a notificações):** desligado até a pessoa ativar em Mais → Avisos do banco, onde o app explica antes o que lê. Só lê os apps de banco escolhidos e só avisos com valor em dinheiro. O texto fica no celular e é apagado depois da resposta; vai para a conta apenas o lançamento que a pessoa confirmar.
- **Finalidade:** funcionamento do app e gestão da conta. Sem anúncios e sem venda de dados.
- **Criptografia em trânsito:** sim. **Pedido de exclusão:** sim, em Mais → Perfil e na página `excluir-conta.html`.

## Acesso ao app
O login é obrigatório. Crie um usuário só para a revisão e informe usuário e senha no Play Console (nunca neste repositório, que é público).

## Vender os planos (faça antes de desligar o período gratuito)
O app só mostra o botão de compra quando o produto existe no Google Play. Siga esta ordem para ninguém pagar sem receber:
1. **Chave do Google:** crie uma conta de serviço no Google Cloud, baixe a chave JSON e convide o e-mail dela no Play Console (Usuários e permissões), com acesso a pedidos e a versões.
2. **Supabase → Edge Functions → Secrets:** `GOOGLE_PLAY_PACKAGE_NAME` = `br.com.copiloto.financeiro` e `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` = conteúdo da chave.
3. **GitHub → Settings → Environments → google-play:** o mesmo `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Com ele, a versão e esta ficha passam a ser enviadas sozinhas.
4. **Só então, Play Console → Monetizar → Assinaturas.** Crie duas, com estes códigos exatos. Em cada uma, crie dois planos básicos com **renovação automática** e ative:

   | Assinatura (código) | Nome | Plano `mensal` (1 mês) | Plano `anual` (1 ano) |
   |---|---|---|---|
   | `zelo_pessoal` | Zelo Pessoal | R$ 16,90 | R$ 119,90 |
   | `zelo_familia` | Zelo Família | R$ 24,90 | R$ 179,90 |

   Não crie oferta de teste grátis: o teste de 7 dias já fica no aplicativo e não pede cartão. Não precisa pagar nada para criar; o Google desconta a parte dele de cada venda.
5. Faça uma compra de teste com um testador de licença e confira se o plano foi liberado.

Nunca coloque a chave neste repositório.
