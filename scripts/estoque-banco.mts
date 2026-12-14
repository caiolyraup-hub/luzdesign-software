// Liga o catálogo ao banco Firebird da loja. Só LÊ o banco da loja. Passo a passo em docs/estoque.md.
//   pnpm estoque:banco tabelas                    tabelas e quantidade de linhas
//   pnpm estoque:banco colunas PRODUTO [--amostra] colunas (e 10 linhas: só na tabela de produtos)
//   pnpm estoque:banco                            simula a carga (não grava nada)
//   pnpm estoque:banco gravar [--desativar-ausentes]
import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { conferirCarga } from "../src/lib/estoque/banco/conferencia";
import { lerConexao, lerConfigBanco, type ConfigBanco } from "../src/lib/estoque/banco/config";
import { abrirFirebird } from "../src/lib/estoque/banco/firebird";
import type { FonteEstoque } from "../src/lib/estoque/banco/fonte";
import { lerCargaDoBanco } from "../src/lib/estoque/banco/leitor";
import { importar, preservarEdicoes, previa, separarFornecedor } from "../src/lib/estoque/importar";
import { criarRepositorioSupabase } from "../src/lib/estoque/repositorio-supabase";

const MAPEAMENTO = "dados/estoque/mapeamento-banco.json";
const argumentos = process.argv.slice(2);
const comando = argumentos.find((a) => !a.startsWith("--")) ?? "simular";

/** Campo escondido: a senha não aparece na tela nem fica no histórico. */
function perguntarSenha(): Promise<string> {
  const entrada = process.stdin;
  if (!entrada.isTTY)
    throw new Error("Sem terminal para digitar a senha: use ESTOQUE_BANCO_SENHA no .env.local.");
  process.stdout.write("Senha do banco da loja (não aparece): ");
  entrada.setRawMode(true);
  entrada.setEncoding("utf8");
  entrada.resume();
  return new Promise((resolver) => {
    let senha = "";
    const ouvir = (texto: string) => {
      for (const c of texto) {
        if (c === "\u0003") process.exit(130);
        if (c === "\r" || c === "\n") {
          entrada.off("data", ouvir);
          entrada.setRawMode(false);
          entrada.pause();
          process.stdout.write("\n");
          return resolver(senha);
        }
        senha = c === "\u007f" || c === "\b" ? senha.slice(0, -1) : senha + c;
      }
    };
    entrada.on("data", ouvir);
  });
}

function lerMapeamentoDoBanco(): ConfigBanco {
  if (!existsSync(MAPEAMENTO)) throw new Error(`Crie ${MAPEAMENTO} (modelo em docs/estoque.md).`);
  return lerConfigBanco(readFileSync(MAPEAMENTO, "utf8"));
}

function fazerBackupConferido() {
  execSync("pnpm backup", { stdio: "inherit" });
  const ultimo = readdirSync("dados/backups").sort().at(-1);
  execSync(`pnpm backup:conferir dados/backups/${ultimo}`, { stdio: "inherit" });
}

async function codigosDosOrcamentos(supabase: SupabaseClient): Promise<string[]> {
  const codigos: string[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabase
      .from("orcamento_itens")
      .select("codigo")
      .not("codigo", "is", null)
      .order("id")
      .range(de, de + 999);
    if (error) throw new Error(`Ler itens: ${error.message}`);
    codigos.push(...data.map((i) => i.codigo as string));
    if (data.length < 1000) return codigos;
  }
}

async function carregar(fonte: FonteEstoque, gravar: boolean) {
  const config = lerMapeamentoDoBanco();
  const carga = await lerCargaDoBanco(fonte, config);
  console.log(`\nLidas ${carga.linhasLidas} linhas; ${carga.produtos.length} produtos válidos.`);
  if (carga.erros.length) {
    console.log(`${carga.erros.length} erro(s) (linhas que não entram):`);
    for (const e of carga.erros.slice(0, 20))
      console.log(`  linha ${e.linha} ${e.codigo ?? ""}: ${e.mensagem}`);
  }
  if (carga.produtos.length === 0) throw new Error("Nada para importar.");

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  const repo = criarRepositorioSupabase(supabase);
  const p = await previa(repo, carga.produtos, carga.codigosVistos);
  console.log(
    `\nNovos ${p.novos} | alterados ${p.alterados} (reativados ${p.reativados}) | ` +
      `iguais ${p.iguais} | ativos que não vieram ${p.ausentes}`,
  );

  const existentes = await repo.listarExistentes();
  const c = conferirCarga(
    preservarEdicoes(separarFornecedor(carga.produtos).produtos, existentes),
    carga.codigosVistos,
    existentes,
    await codigosDosOrcamentos(supabase),
  );
  console.log(`\nPreços que mudam mais de 20%: ${c.precos.length}`);
  for (const x of c.precos) console.log(`  ${x.codigo} ${x.descricao}: ${x.de} -> ${x.para}`);
  console.log(`Mudam de categoria (TIPO no PDF do cliente): ${c.categorias.length}`);
  for (const x of c.categorias.slice(0, 40)) console.log(`  ${x.codigo}: ${x.de} -> ${x.para}`);
  console.log(`Novos sem categoria: ${c.novosSemCategoria.length}`);
  console.log(
    `Códigos orçados que não estão no banco da loja: ${c.orcadosForaDoBanco.join(", ") || "nenhum"}`,
  );

  if (!gravar) {
    console.log('\nSimulação: nada foi gravado. Para gravar: "pnpm estoque:banco gravar".');
    return;
  }
  const desativarAusentes = argumentos.includes("--desativar-ausentes");
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const resposta = await rl.question(
    `\nIsto grava na PRODUÇÃO${desativarAusentes ? ` e desativa ${p.ausentes} produto(s)` : ""}. ` +
      "Digite SIM: ",
  );
  rl.close();
  if (resposta !== "SIM") return console.log("Cancelado: nada foi gravado.");

  fazerBackupConferido();
  const resumo = await importar(repo, carga.produtos, {
    // "estoque_real:" tira a faixa de catálogo provisório.
    origem: "estoque_real:banco_firebird",
    linhasLidas: carga.linhasLidas,
    erros: carga.erros,
    codigosVistos: carga.codigosVistos,
    desativarAusentes,
  });
  console.log(
    `\nGravado: ${resumo.novos} novos, ${resumo.alterados} alterados, ${resumo.desativados} desativados.`,
  );
  fazerBackupConferido();
}

const conexao = lerConexao(process.env);
if (!["tabelas", "colunas", "simular", "gravar"].includes(comando))
  throw new Error(`Comando desconhecido: ${comando}. Use tabelas, colunas, simular ou gravar.`);
if (!conexao.senha) conexao.senha = await perguntarSenha();

const fonte = await abrirFirebird(conexao);
try {
  if (comando === "tabelas") {
    for (const t of await fonte.tabelas()) {
      const n = await fonte.contar(t).catch(() => "?");
      console.log(`${t}\t${n}`);
    }
  } else if (comando === "colunas") {
    const tabela = argumentos.filter((a) => !a.startsWith("--"))[1];
    if (!tabela) throw new Error("Diga a tabela: pnpm estoque:banco colunas PRODUTO");
    console.log((await fonte.colunas(tabela)).join("\n"));
    if (argumentos.includes("--amostra")) console.log(await fonte.amostra(tabela, 10));
  } else {
    await carregar(fonte, comando === "gravar");
  }
} finally {
  await fonte.fechar();
}
