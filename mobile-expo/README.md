# Zelo — app Expo (gluestack-ui)

Nova versão do app, em React Native com Expo, usando os componentes gratuitos do
[gluestack-ui](https://gluestack.io) (licença MIT) com o motor de estilos UniWind
(Tailwind CSS v4). Ainda não substitui o app Android publicado (`android-app/`).

## Fluxo do app
Login → Criar conta / Recuperar senha → Resumo → Transações → Contas → Cartões →
Metas → Relatórios → Perfil → Sair → Login.

| Tela | Arquivo | O que faz |
|---|---|---|
| Login | `src/app/index.tsx` | Usuário e senha pela Edge Function `autenticacao-usuario`; pede o código do app autenticador quando a verificação em duas etapas está ativa |
| Criar conta | `src/app/cadastro.tsx` | Cadastro com aceite dos termos, cria a família e mostra o código de recuperação uma vez |
| Recuperar senha | `src/app/recuperar.tsx` | Nova senha com o código de recuperação (que é trocado por um novo) |
| Resumo | `src/app/(tabs)/inicio.tsx` | Saldo, entradas e saídas, gráfico de 6 meses, gastos por categoria, próximas contas, orçamento e meta |
| Transações | `src/app/(tabs)/lancamentos.tsx`, `transacao.tsx` | Lista por dia, busca e filtros (tipo, categoria, tag, conta); criar, editar, excluir, parcelar |
| Contas e Cartões | `src/app/(tabs)/contas.tsx`, `conta.tsx`, `conta-form.tsx` | Saldo por conta, movimentações, fatura do cartão, limite e pagamento da fatura |
| Metas | `src/app/(tabs)/metas.tsx`, `meta.tsx` | Progresso, quanto guardar por mês e aportes |
| Mais | `src/app/(tabs)/mais.tsx` | Relatórios, orçamento, recorrências, categorias e tags, importação, backup, perfil, segurança, sair |

**Modo demonstração:** o botão "Ver demonstração sem conta" no login (ou `?demo=1`
no endereço web) usa dados de exemplo em memória (`lib/repo-demo.ts`). Tudo pode ser
criado, editado e excluído, e nada sai do aparelho.

## Bibliotecas
- **Expo Router**: navegação. **gluestack-ui + UniWind (Tailwind)**: componentes e estilo.
- **Supabase** (Postgres, Auth com MFA, RLS): dados e login. Toda leitura e escrita passa
  pelas regras de acesso do banco (`lib/repo-supabase.ts`).
- **TanStack Query**: cache e atualização das telas (`lib/queries.ts`).
- **Zod**: validação dos formulários (`lib/schemas.ts`).
- **Day.js**: instalada para datas e períodos.
- **react-native-svg**: gráficos (`components/app/charts.tsx`).
- **expo-document-picker, expo-file-system, expo-sharing**: importação OFX/CSV e backup.

Regras puras e testadas em Node: `lib/stats.ts` (totais, filtros, orçamento, fatura),
`lib/import-parse.ts` (OFX e CSV), `lib/create-rules.ts` (valores e datas).

## Como rodar
```bash
npm install --legacy-peer-deps
npx expo start
```

Testes:
```bash
npm test
```

Checagem de tipos (dividida em duas partes; o projeto inteiro de uma vez estoura a
pilha do TypeScript por causa da profundidade dos tipos do gluestack com UniWind):
```bash
npm run typecheck
```

Para conferir no navegador:
```bash
npx expo export --platform web
```

## Estrutura
- `src/app/`: telas (Expo Router).
- `components/app/`: partes das telas do app.
- `components/ui/`: componentes do gluestack-ui, gerados pelo CLI
  (`npx gluestack-ui@latest add <componente>`).
- `lib/`: dados (Supabase e demonstração), login, cálculos, validação e importação.
- `global.css`: cores da marca (tokens do gluestack).

## Antes de publicar na Play Store
O `app.json` ainda não define o pacote Android. Para substituir o app atual, ele
precisa usar `br.com.copiloto.financeiro` e a mesma chave de assinatura.
