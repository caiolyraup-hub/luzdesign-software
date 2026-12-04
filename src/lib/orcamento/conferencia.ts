// Conferência antes de gerar: o que a vendedora vê na lista é exatamente o que vai para o PDF.
import type { ItemRevisao } from "./itens";

export interface LinhaConferida {
  id: string;
  quantidade: number;
}

/** O que a tela mostrou, para o servidor comparar com o que está salvo. */
export const retratoDosItens = (itens: { id: string; quantidade: number }[]): LinhaConferida[] =>
  itens.map((i) => ({ id: i.id, quantidade: i.quantidade }));

/** true quando o banco tem os mesmos itens, com as mesmas quantidades, que a vendedora conferiu. */
export function confereComOSalvo(
  conferido: LinhaConferida[],
  salvo: { id: string; quantidade: number }[],
): boolean {
  if (conferido.length !== salvo.length) return false;
  const q = new Map(salvo.map((i) => [i.id, i.quantidade]));
  return conferido.every((c) => q.get(c.id) === c.quantidade);
}

export interface TotalPorProduto {
  chave: string;
  codigo: string | null;
  descricao: string;
  unidade: "un" | "m";
  quantidade: number;
  ambientes: number;
}

/** Soma o mesmo produto de todos os ambientes (é o número que o estoque separa). */
export function totaisPorProduto(itens: ItemRevisao[]): TotalPorProduto[] {
  const mapa = new Map<string, TotalPorProduto & { vistos: Set<string> }>();
  for (const i of itens) {
    const chave = i.avulso || !i.codigo ? `avulso:${i.id}` : i.codigo;
    const t = mapa.get(chave) ?? {
      chave,
      codigo: i.avulso ? null : i.codigo,
      descricao: i.descricao,
      unidade: i.unidade,
      quantidade: 0,
      ambientes: 0,
      vistos: new Set<string>(),
    };
    t.quantidade = Math.round((t.quantidade + i.quantidade) * 100) / 100;
    t.vistos.add(i.ambiente.toLowerCase());
    t.ambientes = t.vistos.size;
    mapa.set(chave, t);
  }
  return [...mapa.values()].map((t) => ({
    chave: t.chave,
    codigo: t.codigo,
    descricao: t.descricao,
    unidade: t.unidade,
    quantidade: t.quantidade,
    ambientes: t.ambientes,
  }));
}
