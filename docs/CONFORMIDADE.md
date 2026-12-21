# Conformidade: situação dos 40 requisitos

Revisão técnica de 21/12/2026. Não substitui parecer de advogado. "Pronto" quer dizer escrito e testado neste repositório; só vale para os usuários depois de publicado.

| Tema | Situação | Onde |
|---|---|---|
| 1–9 Segurança de acesso e APIs | Pronto | Supabase Auth, RLS, `_shared/security.ts` |
| 10, 39 Dependências e vulnerabilidades | Pronto | `dependabot.yml`, `monitoramento.yml` |
| 11–14 Política, bases legais, minimização, finalidades | Pronto | `privacidade.html` |
| 15 Consentimento | Pronto | tabela `consentimentos`: versão, data e declaração de idade |
| 16 Cookies | Não se aplica ao app | |
| 17–19 Direitos, exclusão, retenção | Pronto | app, `excluir-conta.html`, política §6 |
| 20 Contratos com operadores | **Responsável:** aceitar e guardar | lista abaixo |
| 21–25 Termos, preços, cobrança, cancelamento, reembolso | Pronto | `termos.html` §3 e §4, tela Planos |
| 26 Identificação do fornecedor | **Responsável:** informar nome completo ou empresa, CPF/CNPJ e endereço | `termos.html`, `privacidade.html` |
| 27, 28 Publicidade e depoimentos | Não há | não publicar depoimento inventado |
| 29 Licenças | Pronto | app: Perfil → Licenças |
| 30 IA | Informado | política §4; a versão 2 não usa |
| 31 Backups | Pronto | `database-backup.yml`, semanal, com teste de restauração |
| 32–35 Logs, monitoramento, incidentes, notificação | Pronto | `monitoramento.yml`, `PLANO_DE_INCIDENTES.md` |
| 36, 37 Testes e revisão | Pronto | `mobile-expo/tests`, Actions |
| 38 Privilégios administrativos | Pronto no banco | **Responsável:** duas etapas nas contas Google, GitHub e Supabase |
| 40 Auditoria | **Responsável:** advogado | |

## Contratos para aceitar e guardar em PDF, fora do repositório
- Supabase: Data Processing Addendum (DPA)
- Google Play: Contrato de Distribuição do Desenvolvedor
- GitHub: Termos e Data Protection Agreement

## Perguntas para o advogado
1. A declaração de autorização dos pais basta para a LGPD (art. 14) e o ECA Digital (Lei 15.211/2025), ou é preciso confirmação do responsável?
2. Os textos de reembolso e retenção estão adequados?
3. Quem vende: pessoa física ou empresa?

## Rotina
- Todo mês: resolver as atualizações do Dependabot.
- Todo ano: apagar comprovantes de compra com mais de 5 anos e rever os textos.
- Mudou `termos.html` ou `privacidade.html` de forma relevante: subir a versão no texto, em `mobile-expo/lib/config.ts` e na lista da função `autenticacao-usuario`.
