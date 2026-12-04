# Modelo de dados

Somente documentação; o SQL entra no dia 2 (05/11). Nomes em português sem acento. RLS por `vendedora_id` em tudo que for de vendedora.

| Tabela             | Campos                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `usuarios`         | id, nome, email, perfil (`vendedora` \| `gerente`)                                                                                                                                                      |
| `produtos`         | codigo (texto, 5 dígitos, PK), categoria, marca, descricao, unidade (`un` \| `m`), preco_unitario, estoque_disponivel (nulo se desconhecido), atributos jsonb (W, K, comprimento), ativo, atualizado_em |
| `produto_apelidos` | codigo, texto                                                                                                                                                                                           |
| `sync_estoque`     | id, iniciado_em, terminado_em, origem, linhas_lidas, linhas_gravadas, erros jsonb                                                                                                                       |
| `clientes`         | id, nome, whatsapp, tipo (`final` \| `arquiteto` \| `eletricista` \| `construtora` \| `empresa`), arquiteto_indicador                                                                                   |
| `orcamentos`       | id, numero, vendedora_id, cliente_id, respostas jsonb, status, valor_total, valor_fechado, validade, gerado_em, enviado_em, fechado_em, perdido_em, motivo_perda                                        |
| `orcamento_itens`  | id, orcamento_id, codigo (nulo se avulso), descricao_congelada, preco_unitario_congelado, quantidade, ambiente, avulso (bool)                                                                           |
| `anexos`           | id, orcamento_id, caminho_storage, tipo                                                                                                                                                                 |
| `eventos`          | id, orcamento_id, usuario_id, de_status, para_status, criado_em                                                                                                                                         |
| `uso_ia`           | id, orcamento_id, tokens_entrada, tokens_saida, custo_estimado, duracao_ms                                                                                                                              |

## Valores

- `orcamentos.status`: rascunho, gerado, enviado, followup_d5, followup_d10, fechado, perdido.
- `orcamentos.motivo_perda` (obrigatório quando perdido): preco, prazo_pronta_entrega, comprou_em_outra_loja, desistiu, sem_resposta.
- `clientes.tipo`: final, arquiteto, eletricista, construtora, empresa.

## Notas

- `orcamento_itens`: com `avulso = true`, `codigo` é nulo e o preço é digitado manualmente. Preço e descrição são congelados ao gerar o PDF.
- `valor_fechado` pode diferir de `valor_total` (negociação); as métricas de "vendido" usam `valor_fechado`.
- `uso_ia` alimenta o controle de custo (teste de custo em 18/11).

## Ajustes do dia 2 (implementado em `supabase/migrations/`)

- Enums no banco: `perfil`, `status_orcamento`, `motivo_perda`, `tipo_cliente`, `unidade` (`un`, `m`), com os mesmos valores de `src/lib/dominio.ts`.
- `usuarios.id` referencia `auth.users(id)`.
- `clientes.vendedora_id` (novo): o cliente pertence à vendedora que o cadastrou.
- `orcamentos.numero` é texto sequencial por ano (`2026-0001`), gerado por gatilho (tabela de apoio `orcamento_contador`).
- Dinheiro em `numeric(12,2)`; quantidade e estoque em `numeric(10,2)` (fita LED é vendida por metro).
- `atualizado_em` com gatilho em `usuarios`, `produtos`, `clientes` e `orcamentos`.
- Gatilho grava em `eventos` a cada mudança de status (e na criação, com `de_status` nulo); também carimba `gerado_em`, `enviado_em`, `fechado_em` e `perdido_em`.
- Restrições: `motivo_perda` obrigatório quando `status = perdido`; item precisa de `codigo` ou ser `avulso`; `produtos.codigo` com 5 dígitos.
- Índices: `orcamentos(vendedora_id, status)`, `orcamento_itens(orcamento_id)` e busca por texto (pg_trgm) em `produtos.descricao` e `produto_apelidos.texto`.
- Regras de acesso: ver `docs/seguranca.md`.

## Ajustes do dia 3 (`20261106000100_estoque.sql`)

- `produtos.codigo`: de 1 a 5 dígitos (antes exatamente 5), porque os códigos reais têm 4 e 5 dígitos (`9520`, `12389`). Sem zeros à esquerda.
- Nova tabela `estoque_mapeamentos` (id, nome, colunas jsonb, criado_em): mapeamento coluna da planilha -> campo, só a gerente lê e escreve. O mais recente pré-preenche a próxima importação.
- Nova função `buscar_produtos(p_texto, p_categoria, p_marca, p_limite)` (security invoker): busca em código, descrição, marca, categoria e `produto_apelidos` (pg_trgm), só produtos ativos. Ver `docs/estoque.md`.

## Ajustes do dia 4 (`20261107000100_formulario.sql`)

- `clientes`: índice único parcial `(vendedora_id, whatsapp) where whatsapp is not null`. O mesmo número pode existir para Aline e para Kely; repetido na mesma vendedora dá erro `23505`. O cliente nasce só com o nome (rascunho) e ganha o WhatsApp na pergunta 2.
- `anexos`: novas colunas `nome_original` e `mime_type`; `tipo` obrigatório e restrito a `foto`, `pdf`, `planta` ou `print`.
- Gatilho `anexos_limite` (antes de inserir): barra o 5º anexo do mesmo orçamento (`Limite de 4 anexos por orçamento.`), com lock para envios simultâneos.
- Função `mesclar_respostas(p_orcamento, p_patch)` (security invoker): mescla respostas parciais em `orcamentos.respostas` de forma atômica, só em orçamento `rascunho` da própria vendedora.
- `orcamentos.respostas` ganha a chave `versao` (hoje `2`; `1` = formulário antigo, ainda legível). Formato completo em `docs/perguntas.md`.
- Bucket `anexos`: limite de 10 MB por arquivo e só `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif` e `application/pdf`. Caminho `{vendedora_id}/{orcamento_id}/{uuid}.{ext}`.

## Cores dos status (proposta do dia 4)

O `docs/` não definia cores; estas estão em `src/lib/orcamento/status.ts` e valem para o selo de status nas listas:

| Status              | Cor           |
| ------------------- | ------------- |
| `rascunho` Rascunho | cinza         |
| `gerado` Gerado     | azul-céu      |
| `enviado` Enviado   | índigo        |
| `followup_d5` D+5   | âmbar         |
| `followup_d10` D+10 | laranja       |
| `fechado` Fechado   | verde         |
| `perdido` Perdido   | rosa/vermelho |

## Ajustes do dia 5 (`20261108000100_ia.sql`)

- `orcamentos.montado_em` (quando a IA montou os itens pela última vez) e `orcamentos.montagem` jsonb (`geracoes`, `pendencias`, `avisos`, `resumo`, `modelo`).
- `orcamento_itens.justificativa` (por que a IA escolheu o item) e `orcamento_itens.ordem` (ordem de exibição, ambientes na ordem montada).
- `uso_ia`: novas colunas `vendedora_id`, `modelo`, `chamadas_ferramenta`, `status` (`em_andamento`, `ok`, `erro`), `erro` e `detalhes` jsonb (anexos enviados, avisos, ferramentas chamadas). Só o service role escreve; só a gerente lê. Os limites diário e por orçamento contam as linhas `ok` (e as `em_andamento` recentes).
- Função `substituir_itens_orcamento(p_orcamento, p_itens, p_valor_total, p_montagem)` (security invoker): troca os itens de uma vez, numa transação, só em rascunho da própria vendedora.

## Ajustes do dia 6 (`20261109000100_revisao_pdf.sql` e `20261109000200_gerar_somente_dona.sql`)

- Nova tabela `configuracoes_loja` (uma linha só, `id = true`): nome_fantasia, razao_social, cnpj, endereco, telefone, whatsapp, instagram, site, `validade_dias` (padrão 7), `desconto_avista_pct` (padrão 10) e `linhas_rodape` (uma condição por linha; aceita `{desconto}` e `{validade_dias}`). Todos os logados leem; só a gerente edita (tela `/gerencia/configuracoes`). Telefone, WhatsApp, Instagram e site começam vazios.
- `orcamentos.pdf_caminho`, `pdf_versao` (0 = ainda sem PDF) e `pdf_versoes` jsonb (`versao`, `caminho`, `gerado_em`, `valor_total` de cada versão). As versões anteriores ficam no Storage.
- `orcamentos.montagem.ambientes_extras`: ambientes acrescentados à mão na revisão (ficam mesmo sem itens).
- Função `recalcular_total_orcamento(p_orcamento)`: soma `preço × quantidade` (arredondado por item) e grava `valor_total`; só a dona e só em rascunho ou gerado.
- Função `gerar_orcamento(p_orcamento, p_pdf_caminho, p_versao, p_total_esperado, p_validade)`: numa transação, relê preço e descrição de `produtos` para os itens com código (item avulso mantém o preço manual), confere que o total é o do PDF, marca `status = 'gerado'`, `gerado_em`, `validade` e guarda o PDF. Recusa: sem itens, avulso com preço 0, produto inativo, versão repetida, caminho fora da pasta da dona e quem não é a dona (inclusive a gerente).
- Bucket privado `pdfs`, caminho `{vendedora_id}/{orcamento_id}/{numero}-v{versao}.pdf`: a vendedora lê, grava e atualiza na própria pasta (sem apagar); a gerente só lê.

## Revisão: quem pode mudar o quê

Item com código tem preço e descrição **sempre do catálogo**: a tela não edita o preço, e ao gerar o PDF o servidor sobrescreve qualquer valor com o de `produtos`. Só o **item avulso** tem preço e descrição editáveis, e precisa de preço maior que 0 para gerar o PDF. A edição fica liberada em `rascunho` e `gerado`; a partir de `enviado` (dia 8) será bloqueada.

## Ajustes do dia 7 (`20261110000100_status.sql` e `20261110000200_analise.sql`)

- `orcamentos.status_em` (quando o status mudou) e a função `mudar_status_orcamento` (a dona muda; transições e motivo de perda obrigatório validados no banco; cada mudança gera evento). Status: rascunho, gerado, enviado, followup_d5, followup_d10, fechado, perdido.
- Nova tabela `orcamento_ambientes` (`orcamento_id`, `nome`, `ordem`, `analise`, `anexos_usados`, único por orçamento e nome sem diferenciar maiúsculas). RLS como `orcamento_itens`: a dona lê e escreve; a gerente só lê; visitante nada.
- `orcamento_itens.motivo_cliente` (texto para o cliente; a `justificativa` continua interna) e `orcamentos.mostrar_analise_pdf` (padrão verdadeiro).
- `uso_ia.tipo` (montagem ou reescrita de análise) e nova versão de `substituir_itens_orcamento`, que também grava os ambientes e as análises.

## Ajustes do dia 8A (`20261110000300_selecao_manual.sql`)

- `orcamento_itens.origem` (`manual`, `lista_colada`, `indicacao_ia`, `montagem_ia`; padrão `manual`; os itens antigos com `justificativa` viraram `montagem_ia`) e `orcamento_itens.descricao_manual` (a vendedora escreveu a descrição; a IA não padroniza essa).
- `uso_ia.tipo` agora aceita `indicacao` e `formatacao`, além de `montagem` e `reescrever_analise`. Os dois novos contam no limite diário.
- Nova tabela `indicacoes_ia` (orçamento, vendedora, ambiente, pedido do cliente, pedido do arquiteto, descrição do ambiente, `usou_anexos`, `resposta` jsonb). RLS como `orcamento_itens`: a dona lê e escreve, a gerente só lê.
- Nova tabela `produtos_descricao_formatada` (código, descrição padronizada, `descricao_origem`, `origem_atualizado_em`). Todas as logadas leem; ninguém grava, só o service role.
- `orcamentos.xlsx_caminho`; as entradas de `pdf_versoes` ganham `xlsx_caminho` (as antigas ficam só com PDF). O bucket `pdfs` aceita também o tipo do XLSX.
- `gerar_orcamento` ganha o parâmetro `p_xlsx_caminho`, mantém a trava de que **só a dona gera** e **deixa de reescrever a descrição** (o servidor grava a final antes); o preço continua sempre vindo de `produtos`.
- A pergunta 6 (`pedido_cliente`) passa a ser opcional.

## Ajustes do dia 8B (`20261110000400_envio_followup.sql`)

- `orcamentos.ultimo_envio_em`: o envio mais recente, de onde contam os follow-ups. `enviado_em` continua sendo o **primeiro** envio (métricas).
- Função `marcar_enviado(p_orcamento, p_data)` (security invoker; dona ou gerência; só de `gerado`): grava as datas e o evento. Recusa data futura (`DATA_FUTURA`) e anterior ao dia em que foi gerado (`DATA_ANTES_DE_GERADO`), no fuso de Maceió. O primeiro envio grava `enviado_em` e `ultimo_envio_em`; os seguintes só o último.
- Função `reabrir_para_edicao(p_orcamento)` (só a dona; de `enviado` e dos follow-ups): volta para `gerado` **sem apagar** as datas de envio ("Editar e enviar nova versão"). "Corrigir: não foi enviado" (`mudar_status_orcamento` para `gerado`) limpa as duas datas.
- Gatilho `bloquear_edicao_itens` em `orcamento_itens` e `orcamento_ambientes`: inserir, alterar ou apagar com o orçamento fora de `rascunho`/`gerado` falha com `EDICAO_BLOQUEADA` (vale para a dona, a gerência e o service role). Apagar o orçamento inteiro continua possível.
- `configuracoes_loja`: `followup_d5_dias` (padrão 5), `followup_d10_dias` (padrão 10, maior que o primeiro), `mensagem_d5` e `mensagem_d10` (marcadores `{cliente}`, `{numero}`, `{vendedora}`). A gerente edita em `/gerencia/configuracoes`.
- Os follow-ups **não** usam cron: são calculados na leitura (`src/lib/orcamento/followup.ts`), em dias corridos do calendário de Maceió a partir de `ultimo_envio_em`.

## Ajustes do dia 9A (`20261111000100_paineis.sql`)

Definições das métricas em `docs/metricas.md`.

- `orcamento_eh_teste(respostas, cliente_id)` e a view `orcamentos_reais` (`security_invoker`): **um único lugar** que decide o que é teste (`respostas.teste = true`, `respostas.teste_rls = "true"` ou cliente cujo nome começa com a palavra TESTE). Todos os números usam a view.
- `metricas_orcamentos(p_inicio, p_fim, p_vendedora)` (`security invoker`): jsonb com uma linha por vendedora e o total (criados, gerados, enviados, fechados e valor, perdidos e valor, perdas por motivo, safra de conversão, em aberto, ticket médio, mediana de dias, indicações pedidas e % de itens por origem). Dias de Maceió, início e fim inclusivos. Com a RLS, a vendedora recebe só a própria linha.
- `serie_semanal_orcamentos(p_fim, p_vendedora)`: 13 semanas (segunda a domingo, Maceió) de enviados, fechados e valor vendido por vendedora.
- `custo_ia_orcamentos(p_inicio, p_fim)`: soma de `uso_ia.custo_estimado` (status `ok`, sem orçamentos de teste) por tipo e o número de orçamentos gerados. Só a gerente executa (`SEM_PERMISSAO` para a vendedora; a RLS de `uso_ia` também esconde as linhas).
- `configuracoes_loja.cambio_usd_brl` (padrão 5,50; entre 0 e 100): converte o custo de IA em reais; é estimativa, a gerente edita em Ajustes.
- Índices por data de etapa em `orcamentos` (`vendedora_id` + criado/gerado/enviado/fechado/perdido), `indicacoes_ia (vendedora_id, criado_em)` e `uso_ia (criado_em)`. O plano com 6.000 orçamentos usa `BitmapOr` sobre eles (teste `plano-sql.test.ts`).
- Follow-ups vencidos não vêm do SQL: são calculados no servidor com `src/lib/orcamento/followup.ts` (mesma regra do dia 8).

## Ajustes do dia 9B

Sem migration: os atalhos (kit de fita, mais usados e duplicar ambiente) usam as tabelas e colunas existentes. Os itens do kit e as cópias de ambiente entram com `origem = manual`. Os dados do catálogo que o kit lê: `produtos.atributos` (`w` potência em W ou W/m, `comprimento` da barra em m; `v`/`tensao` e `comprimento_rolo` se existirem) e, na falta, a descrição ("22W/M", "3M", "24V"). O catálogo provisório não informa a tensão: o kit sugere e pede para confirmar.

## Ajustes do dia 10A (`20261112000100_busca_lista.sql`)

- `hoje_maceio()` e `orcamento_dias_para_vencer(status, validade, hoje)`: **a** regra de vencimento (dias até a validade; 0 = vence hoje, negativo = vencido; nulo para rascunho, fechado, perdido e sem validade). A mesma regra, em TypeScript, está em `src/lib/orcamento/validade.ts`; `busca-sql.test.ts` confere que as duas concordam para todos os status e distâncias.
- `listar_orcamentos(p jsonb)` (`security invoker`): busca, filtros, ordem e paginação por cursor da lista de orçamentos. Entrada e saída descritas no comentário da migration. A busca olha número, nome do cliente, nome do arquiteto, WhatsApp (só dígitos, a partir de 3) e código (exato) ou descrição de produto nos itens. Dígitos de um código também casam com WhatsApp (ruído aceito; não perde resultado).
- `clientes.whatsapp_digitos` (coluna gerada, só os dígitos do WhatsApp) e índices `pg_trgm` em número do orçamento, nome e arquiteto do cliente, dígitos do WhatsApp e descrição do item; índice em `orcamento_itens(codigo)`; índices `(vendedora_id, atualizado_em desc, id desc)` e `(vendedora_id, validade)` em `orcamentos`.

## Ajustes do dia 10B (`20261112000200_renovar_validade.sql`)

- Função `renovar_validade(p_orcamento, p_pdf_caminho, p_xlsx_caminho, p_versao, p_total_esperado, p_validade, p_manter_precos)` (`security definer`; dona ou gerência): volta para `gerado` sem apagar as datas de envio, aplica o preço do catálogo (ou mantém os congelados), grava a nova versão e a validade e marca a versão em `pdf_versoes` com `renovada`, `manteve_precos`, `validade` e `por`. Recusa: sem permissão, status fora de gerado/enviado/follow-ups, versão repetida, caminho fora da pasta da dona, sem itens, avulso sem preço, produto inativo e total divergente (tudo desfeito).

## Ajustes do dia 10C (`20261112000300_exportacao.sql`)

- Nova tabela `eventos_exportacao` (usuario_id, criado_em, `filtros` jsonb, `incluiu_teste`, `linhas` = orçamentos exportados, `detalhes` jsonb com as contagens por aba): auditoria de quem exportou o quê. RLS: a gerência lê tudo, a vendedora só as próprias; **sem política de escrita** (só o servidor grava, com a chave de serviço, na rota `/exportar`).
- `listar_orcamentos` ganha o parâmetro `sem_contagem` (pula o total e a contagem por status; a exportação pagina em lotes de 100 e não precisa deles).

## Ajustes do dia 10D (`20261112000400_clientes.sql`)

- `clientes.observacoes` (texto de até 1.000 caracteres): notas da vendedora sobre o cliente ("prefere fita 3000 K, obra termina em dezembro"). Usa a RLS que já existia (só a dona altera; a gerência lê) e **nunca é enviada à OpenAI**.
- `listar_clientes(p jsonb)` (`security invoker`): lista paginada por cursor (nome + id), com busca por nome, arquiteto ou WhatsApp (só dígitos) e, para a gerência, filtro por vendedora; devolve por cliente a quantidade de orçamentos, fechados, valor vendido e a data do último.
- `possiveis_duplicados()` (só a gerência, `SEM_PERMISSAO` para a vendedora): pares de clientes da **mesma vendedora** com o mesmo WhatsApp (só dígitos) ou nome muito parecido (similaridade de trigramas ≥ 0,6).
- `juntar_clientes(p_manter, p_remover)` (`security definer`, só a gerência): move os orçamentos do removido para o mantido, junta as observações, completa WhatsApp e arquiteto se faltarem, grava o registro em `clientes_fusoes` (o cadastro removido inteiro, quantos orçamentos moveu e quem juntou; só a gerência lê, ninguém grava pelo cliente) e apaga o removido. Recusa clientes de vendedoras diferentes.

## Dia 11A: endereço da obra

- `orcamentos.endereco` e `clientes.endereco` (texto, nulo, até 200 caracteres). O do cliente é o último informado e pré-preenche o formulário quando o WhatsApp já existe. Migration `20261113000100_endereco.sql` (também devolve `endereco` em `listar_orcamentos`).
- Aparece na tela do orçamento, na ficha do cliente, no PDF e no XLSX do orçamento (só se preenchido) e na exportação da base (aba Orçamentos: "Endereço da obra"; aba Clientes: "Último endereço informado"). Não vai à OpenAI.

## Dia 11B: arquitetos

Migrations `20261113000200_arquitetos.sql`, `..300_filtro_arquiteto.sql` e `..400_exportacao_arquiteto.sql`.

- `arquitetos` (id, nome, escritorio, whatsapp, email, `aniversario_dia`/`aniversario_mes` juntos e `aniversario_ano` opcional, `foto_path`, observacoes, ativo, criado_por, timestamps). Índices `pg_trgm` em nome e escritório. **Nenhuma coluna de comissão** (as do dia 11D vivem em tabelas só do dono). 29/02 é aceito; 31/04 não.
- RLS: todo logado **lê os ativos** (a gerência lê também os desativados); qualquer logado **cria** em nome próprio (`criado_por = auth.uid()`); **editar, desativar, apagar e juntar** só a gerência.
- Foto: bucket privado `arquitetos`, sem política para o cliente. O navegador reduz para 400 x 400 JPEG 0,8; o servidor confere tipo/tamanho (300 KB), grava com a chave de serviço e entrega por URL assinada de 5 min (`src/lib/arquitetos/servidor.ts`).
- `clientes.arquiteto_id` e `orcamentos.arquiteto_id` (FK, `on delete set null`). `clientes.arquiteto_indicador` continua como texto, mas agora é copiado do cadastro por trigger (e acompanha renomeações). `clientes.arquiteto_texto_legado` guarda o que foi digitado antes, para conferência.
- Migração dos dados: um cadastro por nome normalizado (minúsculas, sem acento, espaços únicos; `normalizar_nome_arquiteto`, espelhada em TypeScript e testada). No banco real virou 3 cadastros (Guilherme, Mario Gama Teste, Ulisses), sem grafias duplicadas.
- `listar_arquitetos(p)` (security invoker): números de indicados, fechados e vendido respeitam a RLS (a vendedora vê só os dela). `juntar_arquitetos(manter, remover)` (security definer, só gerência): move orçamentos e clientes, completa os dados que faltam, apaga o outro e registra em `eventos_arquiteto` (só a gerência lê; só o servidor grava).
- `configuracoes_loja.mensagem_aniversario` (padrão cordial, com `{arquiteto}` e `{vendedora}`), editável em Ajustes.
- `listar_orcamentos` aceita `arquiteto_id` e devolve `endereco` e `arquiteto_id`.

## Dia 11C: catálogo protegido

Migration `20261113000500_catalogo_protegido.sql`. `produtos.marca` foi **apagada**. `produtos_dados_fornecedor` (codigo PK/FK, fabricante, referencia_fabricante, `referencias_normalizadas` text[], modelo, descricao_fornecedor, atributos_fornecedor) só a gerência lê e escreve (RLS com `eh_gerente()`). `produtos.descricao` é a descrição comercial limpa. `consultas_referencia` (limite de 30 por minuto) e `buscar_por_referencia(texto)` (security definer: igualdade exata, devolve só código e descrição). `buscar_produtos` mantém a assinatura; para a vendedora a coluna `marca` volta nula e o filtro por fabricante é ignorado. Não existe coluna de custo no estoque.

## Dia 11D: perfil dono e comissões

Migrations `20261113000600_perfil_dono.sql` e `20261113000700_comissoes.sql`.

- `perfil` ganha `dono`. `eh_gerente()` vale para gerente **ou dono** (todas as políticas antigas aceitam o dono); `eh_gerencia()` é o mesmo; `eh_dono()` é só o dono.
- `configuracoes_comissao` (singleton; `base` só `valor_fechado`; `percentual_arquiteto_padrao`, `percentual_vendedora_padrao`, `percentual_vendedora_com_arquiteto`, todos **vazios** no início, 0 a 30), `comissoes_arquiteto_percentual` e `comissoes_vendedora_percentual` (percentual próprio, `vigente_desde`).
- `comissoes` (orcamento_id, tipo `arquiteto`/`vendedora`, beneficiario_id, base, **percentual congelado**, valor, competencia = mês do fechamento em Maceió, status `a_pagar`/`paga`/`cancelada`, paga_em, observacao, `revisar`). Única por (orçamento, tipo). **RLS: só o dono lê e escreve** (a gerente também não vê).
- Gatilho `orcamentos_comissao` (security definer) em `update of status`: ao fechar grava as linhas (`comissao_linhas`); ao reabrir cancela as a pagar e marca as pagas com `revisar`. Orçamento de teste não gera comissão. `recalcular_comissao(id)` e `calcular_fechamentos_anteriores(gravar)` são só do dono.

## Dia 15 e 16 (`20261123000100_apagar_orcamentos.sql`, `20261124000100_documento_sem_descricao.sql`, `20261124000200_envio_registrado.sql`)

- `apagar_todos_orcamentos(p_executar, p_incluir_piloto, p_apagar_clientes, p_reiniciar_contador)`: só service role; simula por padrão e, ao executar, apaga numa transação o que depende de orçamento. Catálogo, usuários, arquitetos, percentuais e configurações ficam. Ver `pnpm orcamentos:apagar-todos`.
- `configuracoes_loja.documento_mostrar_descricao`: **sem uso desde 25/11/2026** (o PDF sempre mostra código e tipo; a planilha do estoque sempre mostra tudo). A coluna fica no banco com o padrão `false`.
- `mudar_status_orcamento(..., p_data_envio date default null)`: fechar ou perder um orçamento que ainda não tem envio registrado exige a data do envio (`ENVIO_OBRIGATORIO`; mesmas regras de `marcar_enviado`). O gatilho `carimbar_status_orcamento` nunca deixa `fechado` ou `perdido` com `enviado_em` vazio (rede de segurança para caminhos do servidor).
- `orcamentos.piloto`, `orcamento_itens.origem = 'kit'` e o filtro "Piloto" da lista vieram no dia 14 (`20261118000200_piloto.sql`, `20261119000100_kit_piloto_filtro.sql`).

## Ajustes do valor vendido (dia 18)

`orcamento_ajustes`: orçamento, quem, valor orçado, valor anterior, valor novo, motivo (`desconto_avista`, `desconto_negociado`, `mudou_itens`, `outro`), observação e data. Gravada por gatilho em `orcamentos`; lê quem enxerga o orçamento; ninguém escreve à mão. Funções `fechar_com_ajuste` e `corrigir_valor_fechado` (a comissão a pagar acompanha o valor; a paga é marcada para revisão).
