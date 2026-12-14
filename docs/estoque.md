# Estoque e catálogo de produtos

`produtos` é a **única fonte de preço** do sistema. A IA só escolhe códigos desta tabela; o servidor aplica o preço. Ver `CLAUDE.md`.

## Como importar a planilha (gerência)

1. Entre como gerente e abra **Estoque** (`/gerencia/estoque`).
2. **Importar planilha**: escolha o arquivo `.xlsx` ou `.csv` (até 4 MB). Arquivo `.xls` antigo: abra no Excel e salve como `.xlsx`.
3. **Mapeamento**: para cada campo do sistema, escolha a coluna da planilha. Código, descrição e preço são obrigatórios. O sistema sugere pelo nome do cabeçalho e, nas próximas vezes, já vem com o último mapeamento salvo.
4. **Prévia**: mostra quantos produtos são novos, alterados, sem mudança e com erro. Linhas com erro não entram; as demais seguem.
5. **Confirmar**. Marque **Desativar ausentes** só se a planilha for o estoque completo: produtos ativos que não vieram ficam `ativo = false` (nunca são apagados).

Cada carga grava uma linha em `sync_estoque` (início, fim, origem, linhas lidas e gravadas, erros por linha), exibida no card **Última carga**.

## Formato esperado

| Campo do sistema   | Obrigatório | Observações                                                                     |
| ------------------ | ----------- | ------------------------------------------------------------------------------- |
| Código             | sim         | 1 a 5 dígitos, como texto, **sem** completar com zeros (`9520`, `12389`).       |
| Descrição          | sim         |                                                                                 |
| Preço unitário     | sim         | Aceita `1.234,56`, `R$ 37,00` e `37.5`. Zero é válido; negativo não.            |
| Categoria, Marca   | não         | Se a coluna não for mapeada, o valor existente é mantido.                       |
| Unidade            | não         | `m`, `mt`, `mts`, `metro` viram `m` (fita LED); qualquer outra coisa vira `un`. |
| Estoque disponível | não         | Vazio = desconhecido (nulo).                                                    |
| W, K, Comprimento  | não         | Vão para `atributos` (`w`, `k`, `comprimento`).                                 |

Regras da carga:

- **Upsert por código.** Produto igual não é regravado (preserva `atualizado_em`).
- Campos opcionais que não foram mapeados **não sobrescrevem** o que já existe.
- Código repetido na planilha: vale a última linha, e o aviso aparece nos erros da carga.
- CSV: separador `;`, `,` ou tabulação e codificação UTF-8 ou Latin-1 são detectados sozinhos.

## Catálogo provisório (enquanto a planilha real não chega)

`pnpm catalogo:provisorio` monta o catálogo a partir de `dados/orcamentos-37-extraidos.json` e grava com `origem = 'provisorio-37-orcamentos'`. Gera `dados/relatorio-catalogo-provisorio.md`. É idempotente (rodar de novo não altera nada). Opção `--sem-gravar` só gera o relatório.

Como lê cada linha `[qt, "CATEGORIA CODIGO", ".DESCRICAO", (ambiente,) unitário, total]`:

- O código é o número de 4 ou 5 dígitos em "CATEGORIA CODIGO". Números do modelo do fabricante na descrição (ex.: `MB LOYO 6819`) **não** são código da loja; linhas sem código, e "A DEFINIR", são ignoradas e contadas.
- Descrição mais frequente vira `descricao`; as outras viram `produto_apelidos`. Preço: o do orçamento mais recente (divergências listadas no relatório).
- Fita com "FITA" na descrição vira categoria `FITA LED` e unidade `m`. Perfil é assumido `un` (preço por barra).
- Marca detectada pela descrição (MB, NIT, STELLA, ASTRA, USINA, OPUS, ZIBO, MOLDI).

Os arquivos de `dados/` com nomes de clientes (`orcamentos-37-extraidos.json`, `dados/estoque/`) estão no `.gitignore`.

## Busca

Função SQL `buscar_produtos(p_texto, p_categoria, p_marca, p_limite)` (security invoker, só produtos ativos). Procura em código, descrição, marca, categoria e apelidos: todas as palavras digitadas precisam aparecer, ou a descrição precisa ser parecida o bastante (pg_trgm, tolera erro de digitação). Ordena por semelhança; código exato vem primeiro. Cliente em `src/lib/estoque/buscar.ts`; tela em `/produtos`.

## Quando a loja trocar de sistema (ou a planilha for substituída)

A tabela `produtos` não muda. Só muda a **origem**:

- Outra planilha: importe pela mesma tela e salve o novo mapeamento.
- Integração direta (API ou banco do sistema da loja): escreva um leitor que devolva `ProdutoImportacao[]` e chame `importar()` (`src/lib/estoque/importar.ts`) com `origem` próprio. Prévia, `sync_estoque`, upsert e "desativar ausentes" funcionam igual.
- Ao importar a planilha real pela primeira vez, compare com o provisório (códigos presentes, preços diferentes, códigos que sumiram) antes de desativar o que veio dos orçamentos. Se a loja usar códigos com zeros à esquerda ou outro formato, é preciso reconciliar os códigos do provisório.

## Banco Firebird da loja

O catálogo pode vir direto do banco Firebird do sistema da loja. O site (Vercel) **não** se conecta a ele: quem lê é o comando `pnpm estoque:banco`, numa máquina que alcança o banco, e a carga passa pelo mesmo importador da planilha.

```
Firebird da loja ──(somente leitura)──> pnpm estoque:banco ──> Supabase (produtos) ──> site
```

| Arquivo (`src/lib/estoque/banco/`) | O que faz                                                      |
| ---------------------------------- | -------------------------------------------------------------- |
| `config.ts`                        | conexão (`ESTOQUE_BANCO_*`) e mapeamento de colunas            |
| `firebird.ts`                      | única parte que fala com o Firebird; transação somente leitura |
| `leitor.ts`                        | converte as linhas para o formato do importador                |
| `conferencia.ts`                   | preços que mudam muito, categorias e códigos que faltam        |
| `scripts/estoque-banco.mts`        | o comando                                                      |

### O que pedir à loja

1. O nome do sistema de estoque e a versão do Firebird (2.5, 3, 4 ou 5).
2. Onde o banco fica: IP do computador na rede da loja, porta (padrão 3050) e o caminho do `.fdb`/`.gdb` naquele computador. Ou uma **cópia** do arquivo.
3. Um usuário **somente de leitura** (só `SELECT` na tabela de produtos) e a senha. A senha vai só no terminal ou no `.env.local`: nunca no chat, no git ou em relatório.

Não abra a porta 3050 para a internet.

### Ligar

Na rede da loja, preencha `ESTOQUE_BANCO_*` no `.env.local` (modelo em `.env.example`).

Com uma **cópia do arquivo** em vez da rede: instale o servidor Firebird da mesma versão nesta máquina, copie o arquivo para uma pasta temporária fora do repositório (`%TEMP%\luz-estoque`), aponte `ESTOQUE_BANCO_CAMINHO` para a cópia e apague a pasta no fim.

1. `pnpm estoque:banco tabelas`: ache a tabela de produtos.
2. `pnpm estoque:banco colunas NOME_DA_TABELA --amostra`: veja as colunas. Use `--amostra` só na tabela de produtos (as outras podem ter dados de clientes).
3. Crie `dados/estoque/mapeamento-banco.json` (fora do git):

```json
{
  "tabela": "PRODUTO",
  "colunas": {
    "codigo": "CODIGO",
    "descricao": "DESCRICAO",
    "preco_unitario": "PRECO_VENDA",
    "categoria": "GRUPO",
    "estoque_disponivel": "SALDO"
  },
  "categorias": { "ILUMINACAO EMBUTIR": "EMBUTIDO" }
}
```

Os nomes acima são só exemplo. Se os dados estiverem em mais de uma tabela, ou for preciso filtrar inativos, troque `"tabela"` por `"consulta": "SELECT ... FROM ... WHERE ..."`. Outros campos aceitos: `marca`, `referencia_fabricante`, `modelo`, `unidade`, `w`, `k`, `comprimento`. **Custo não é lido.**

`categorias` traduz o grupo da loja para a categoria do catálogo, que é o **tipo que o cliente lê no PDF**. Sem a coluna `categoria`, os produtos atuais mantêm a sua, mas os novos entram sem tipo.

4. `pnpm estoque:banco`: **simula** e mostra novos, alterados, ausentes, preços que mudam mais de 20%, trocas de categoria e códigos já orçados que não estão no banco.
5. `pnpm estoque:banco gravar`: pede `SIM`, faz o backup, grava e faz outro backup. `--desativar-ausentes` inativa o que não veio (nunca apaga); use só quando a consulta traz o catálogo inteiro.

Regras: código sem zeros à esquerda, saldo negativo vira zero, preço com duas casas, e a descrição editada pela gerência continua valendo.

### Depois: atualização automática

Fica para quando a ligação manual estiver conferida. Um agendamento no computador da loja não deve guardar a chave de administrador do Supabase; o caminho é criar no site um endereço protegido por um token próprio, que só recebe a lista de produtos, e agendar o envio.

## Arquivos

- `src/lib/estoque/`: `lerPlanilha`, `mapeamento` (aplicar, validar, sugerir), `importar`, `repositorio-supabase`, `buscar`, `provisorio`.
- `src/app/(app)/gerencia/estoque/`: tela e ações do servidor (conferem que quem chama é gerente).
- `supabase/migrations/20261106000100_estoque.sql`.

## Dia 11C: fabricante e referência separados

A importação (`src/lib/estoque/importar.ts`, função `separarFornecedor`) grava `produtos` com a **descrição comercial limpa** e `produtos_dados_fornecedor` com fabricante, referência, modelo e o texto original. No mapeamento de colunas, **Marca** virou "Fabricante (só a gerência vê)" e há dois campos novos, **Referência do fabricante** e **Modelo**. O que a planilha não trouxer é extraído do texto da descrição pelo limpador. A tabela `produtos` não tem mais a coluna `marca`.

- `pnpm catalogo:proteger` limpa o catálogo já gravado (idempotente: parte de `descricao_fornecedor`), limpa os apelidos e apaga o cache de descrições da IA. Rodado em 13/11/2026: 158 produtos, 157 descrições alteradas.
- `pnpm itens:limpar-descricoes [--gravar]` corrige a descrição congelada de itens de orçamentos ainda não enviados, **sem mexer no preço**, e lista os que já foram enviados.
- Efeito colateral inevitável: perfis e alguns embutidos que só se distinguiam pela referência ficam com a mesma descrição comercial (10 grupos). A vendedora os distingue pelo **código interno** e, quando o arquiteto manda a referência, pela busca por referência.

## Dia 16: documentos só com o código; banco do estoque

- O PDF e a planilha do orçamento mostram só o **código** do produto (Ajustes > "Documento do cliente" liga a descrição de volta). As telas internas e a exportação da gerência continuam com a descrição.
- A ligação ao banco da loja (Firebird) tem a infraestrutura pronta: veja **Banco Firebird da loja**, abaixo.
