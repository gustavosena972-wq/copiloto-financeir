# Copiloto Financeiro — app Expo (gluestack-ui)

Nova versão do app, em React Native com Expo, usando os componentes gratuitos do
[gluestack-ui](https://gluestack.io) (licença MIT) com o motor de estilos UniWind
(Tailwind CSS v4). Ainda não substitui o app Android publicado (`android-app/`).

## O que já existe
- **Login** (`src/app/index.tsx`): usuário e senha pela Edge Function
  `autenticacao-usuario`, a mesma do app atual. A sessão fica salva no aparelho.
- **Início** (`src/app/inicio.tsx`): saldo do mês, entradas e saídas, aviso de teste
  grátis, contas que vencem em 7 dias e gastos por categoria, lidos do Supabase.
  Abra `/inicio?demo=1` para ver com dados de exemplo.

## Como rodar
```bash
npm install --legacy-peer-deps
npx expo start
```

Para conferir no navegador:
```bash
npx expo export --platform web
```

## Estrutura
- `src/app/`: telas (Expo Router).
- `components/app/`: partes das telas do Copiloto.
- `components/ui/`: componentes do gluestack-ui, gerados pelo CLI
  (`npx gluestack-ui@latest add <componente>`).
- `lib/`: Supabase, login e cálculos do mês.
- `global.css`: cores da marca (tokens do gluestack).

## Antes de publicar na Play Store
O `app.json` ainda não define o pacote Android. Para substituir o app atual, ele
precisa usar `br.com.copiloto.financeiro` e a mesma chave de assinatura.
