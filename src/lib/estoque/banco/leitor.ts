// Converte as linhas do banco da loja no mesmo formato da planilha, para passar pelo mesmo
// mapeamento, validação e importação (`importar.ts`). Custo não é lido: só o que está em "colunas".
import { prepararCarga, type CargaPreparada } from "../mapeamento";
import type { Mapeamento } from "../tipos";
import { montarConsulta, type ConfigBanco } from "./config";
import type { FonteEstoque, LinhaBanco } from "./fonte";

/** Número vira texto com vírgula: "12,375" não é confundido com milhar ("12.375"). */
function comoTexto(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "number") return String(valor).replace(".", ",");
  if (typeof valor === "boolean") return valor ? "S" : "N";
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === "string") return valor.trim();
  if (typeof valor === "bigint") return String(valor);
  return ""; // blob binário e afins
}

export function converterLinhas(
  linhas: LinhaBanco[],
  config: ConfigBanco,
): { linhas: Record<string, string>[]; mapeamento: Mapeamento } {
  // O Firebird devolve os nomes em maiúsculas; o arquivo de mapeamento pode usar qualquer caixa.
  const mapeamento = Object.fromEntries(
    Object.entries(config.colunas).map(([campo, coluna]) => [campo, coluna!.toUpperCase()]),
  ) as Mapeamento;
  const categorias = new Map(
    Object.entries(config.categorias ?? {}).map(([de, para]) => [de.trim().toUpperCase(), para]),
  );

  const convertidas = linhas.map((linha) => {
    const r: Record<string, string> = {};
    for (const [coluna, valor] of Object.entries(linha)) r[coluna.toUpperCase()] = comoTexto(valor);

    const codigo = mapeamento.codigo!;
    r[codigo] = (r[codigo] ?? "").replace(/^0+(?=\d)/, "");
    // Sistemas de loja costumam ter saldo negativo: vira zero em vez de descartar o produto.
    const estoque = mapeamento.estoque_disponivel;
    if (estoque && r[estoque]?.startsWith("-")) r[estoque] = "0";
    const categoria = mapeamento.categoria;
    if (categoria)
      r[categoria] = categorias.get((r[categoria] ?? "").toUpperCase()) ?? r[categoria];
    return r;
  });
  return { linhas: convertidas, mapeamento };
}

export async function lerCargaDoBanco(
  fonte: FonteEstoque,
  config: ConfigBanco,
): Promise<CargaPreparada> {
  const brutas = await fonte.consultar(montarConsulta(config));
  if (brutas.length === 0) return { produtos: [], erros: [], codigosVistos: [], linhasLidas: 0 };
  const faltando = Object.values(config.colunas).filter(
    (c) => !Object.keys(brutas[0]).some((k) => k.toUpperCase() === c!.toUpperCase()),
  );
  if (faltando.length > 0)
    throw new Error(`O banco não devolveu a(s) coluna(s): ${faltando.join(", ")}.`);

  const { linhas, mapeamento } = converterLinhas(brutas, config);
  const carga = prepararCarga(linhas, mapeamento);
  // Centavos: mais casas fariam o mesmo produto parecer "alterado" em toda carga.
  for (const p of carga.produtos) p.preco_unitario = Math.round(p.preco_unitario * 100) / 100;
  return carga;
}
