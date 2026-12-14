// O que a gerência precisa olhar antes de gravar a carga do banco da loja.
import type { ProdutoExistente } from "../importar";
import type { ProdutoImportacao } from "../tipos";

export interface ConferenciaCarga {
  /** Preços que mudam mais que o limite (padrão 20%). */
  precos: { codigo: string; descricao: string; de: number; para: number }[];
  /** Produtos existentes que mudam de categoria (o TIPO do PDF do cliente). */
  categorias: { codigo: string; de: string; para: string }[];
  /** Produtos novos sem categoria: no PDF do cliente sairiam sem TIPO. */
  novosSemCategoria: string[];
  /** Códigos usados em orçamentos que não existem no banco da loja. */
  orcadosForaDoBanco: string[];
}

export function conferirCarga(
  produtos: ProdutoImportacao[],
  codigosVistos: string[],
  existentes: Map<string, ProdutoExistente>,
  codigosOrcados: string[],
  limite = 0.2,
): ConferenciaCarga {
  const r: ConferenciaCarga = {
    precos: [],
    categorias: [],
    novosSemCategoria: [],
    orcadosForaDoBanco: [],
  };
  for (const p of produtos) {
    const antigo = existentes.get(p.codigo);
    if (!antigo) {
      if (!p.categoria) r.novosSemCategoria.push(p.codigo);
      continue;
    }
    const de = antigo.preco_unitario;
    const para = p.preco_unitario;
    if (de !== para && (de === 0 || Math.abs(para - de) / de > limite))
      r.precos.push({ codigo: p.codigo, descricao: antigo.descricao, de, para });
    if (p.categoria !== undefined && p.categoria !== antigo.categoria)
      r.categorias.push({
        codigo: p.codigo,
        de: antigo.categoria ?? "—",
        para: p.categoria ?? "—",
      });
  }
  const noBanco = new Set(codigosVistos);
  r.orcadosForaDoBanco = [...new Set(codigosOrcados)].filter((c) => !noBanco.has(c)).sort();
  return r;
}
