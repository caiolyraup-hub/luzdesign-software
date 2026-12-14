# Luz Design Orçamentos

Sistema web em que as vendedoras de uma loja de iluminação em Maceió criam orçamentos com IA e registram o status de cada um, e a gerência acompanha a conversão de cada vendedora. Entrega final: 24/11/2026. Plano em `docs/plano.md`.

## Produto

- Usuários: **Aline** e **Kely** (perfil `vendedora`) e **Gerência** (perfil `gerente`). Cada vendedora só vê os próprios orçamentos e números. A gerente vê todas.
- Criação do orçamento: a vendedora preenche **uma tela** com as 8 perguntas (obrigatórias à vista, opcionais recolhidas; `docs/perguntas.md`) e envia **até 4 anexos** (foto, PDF, planta, print). A **vendedora seleciona os produtos à mão**, por ambiente (busca por código, descrição ou marca; colar lista do arquiteto). A IA (**OpenAI `gpt-5.6-sol`**, via `OPENAI_MODEL`) só sugere (Indicação da IA) e padroniza texto. Ao gerar (depois da conferência de quantidades), o sistema cria o PDF para o cliente (só tipo e código, ex.: "LED 4222") e a planilha XLSX do estoque (editável, com descrição, fabricante, referência, tamanho e voltagem; uso interno).
- Status: Rascunho → Gerado → Enviado → Follow-up D+5 → Follow-up D+10 → Fechado | Perdido. Ao marcar Perdido, o motivo é obrigatório: preço, prazo/pronta-entrega, comprou em outra loja, desistiu ou sem resposta.
- Valor vendido diferente do orçado exige motivo e fica registrado em `orcamento_ajustes` (inclusive correções depois de fechado).
- Métricas por vendedora: criados, enviados, conversão em quantidade e em valor, valor vendido, valor que deixou de vender (soma dos perdidos, por motivo), valor em aberto, ticket médio e tempo até fechar.
- Catálogo: vem do controle de estoque da loja (sistema ainda não identificado). A versão 1 importa planilha XLSX/CSV com mapeamento de colunas salvo. O sistema da loja usa Firebird: `pnpm estoque:banco` lê o banco (somente leitura) e usa o mesmo importador (`docs/estoque.md`).
- Rodapé padrão do orçamento: 10% de desconto à vista, validade de 7 dias, prazo de 30 a 45 dias úteis após o pagamento, sem troca de encomenda, mercadoria frágil.

## Regra central da IA

A vendedora escolhe os produtos. A IA só (1) sugere produtos na **Indicação da IA**, que a vendedora aceita ou não, e (2) padroniza a descrição e o nome dos ambientes. O servidor aplica o preço do catálogo e calcula os totais; a IA nunca grava item nem define preço. Preço e descrição ficam congelados no item quando o orçamento é gerado. Item sem código vira "item avulso", com preço manual. Nunca confie em preço, descrição ou total vindos da IA, e nunca envie nome ou WhatsApp do cliente à OpenAI.

## Stack

Next.js (App Router) + TypeScript strict + Tailwind CSS (Vercel); Supabase (Postgres com RLS, Auth, Storage, cron); OpenAI SDK (só no servidor); pnpm, ESLint, Prettier, Vitest.

Comandos: `pnpm dev`, `pnpm lint`, `pnpm build`, `pnpm test` (rápido, sem rede), `pnpm test:rls` (isolamento, no projeto Supabase de **testes** `luz-design-testes`), `pnpm test:e2e` (Playwright, celular 390 px, também no projeto de testes), `pnpm ia:testar` (chama a OpenAI de verdade: 1 Indicação e a padronização de 10 códigos; centavos de dólar), `pnpm ia:avaliar` (Indicação em 5 ambientes dos orçamentos reais, relatório em `dados/avaliacao/relatorio-ia.md`; cerca de US$ 0,4 por rodada), `pnpm exportacao:exemplo` (gera `dados/exemplo-exportacao.xlsx` com dados fictícios), `pnpm pdf:exemplo` (gera `dados/exemplo-orcamento.pdf` e `.xlsx` para ver o visual), `pnpm format`.

## Convenções

- Código e nomes de tabelas/colunas em português sem acento (`orcamentos`, `orcamento_itens`, `produtos`, `vendedora_id`).
- Textos de interface em português do Brasil (com acentos).
- Mobile-first, fonte mínima de 16 px, barra de navegação inferior no celular.
- Nenhuma chave de API no cliente. `OPENAI_API_KEY` e `SUPABASE_SERVICE_ROLE_KEY` só existem no servidor; só `NEXT_PUBLIC_*` pode ir ao navegador.
- Não invente dados de produtos.
- Tipos de domínio em `src/lib/dominio.ts`.
- O Next.js desta versão tem mudanças em relação ao que se conhece: consulte `node_modules/next/dist/docs/` antes de usar APIs novas (ver `AGENTS.md`).

## Testes nunca tocam a produção

Todos os testes (`test:rls`, a matriz e o e2e) rodam **só** no projeto `luz-design-testes`, com as chaves de `.env.test.local`; o `.env.local` é só da produção. Se qualquer variável tiver o ref de produção (`xdrubtojofckgxilkttm`), o teste falha no começo, e não há variável para liberar. Detalhes e criação do projeto: `docs/testes.md`.

## Segurança

O isolamento entre vendedoras é feito **no banco, com RLS por `vendedora_id`**, nunca só na tela. Filtrar na interface não conta como proteção. Todo acesso do cliente passa por políticas RLS; a service role só é usada em código de servidor que realmente precise ignorá-las.
