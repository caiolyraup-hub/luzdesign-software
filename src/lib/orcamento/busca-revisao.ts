import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarProdutos, type ProdutoBusca } from "@/lib/estoque/buscar";
import { candidatoReferencia } from "./referencia-lista";

/** Busca no catálogo com a sessão da vendedora (RLS). Só produtos ativos. Código exato vem primeiro. */
export async function buscarParaRevisao(
  supabase: SupabaseClient,
  texto: string,
  categoria: string | null,
): Promise<ProdutoBusca[]> {
  const produtos = await buscarProdutos(supabase, {
    texto: texto.slice(0, 120),
    categoria: categoria ? categoria.slice(0, 40) : null,
    limite: 20,
  });
  if (produtos.length > 0 || !candidatoReferencia(texto)) return produtos;
  // Nada achado e o texto parece a referência inteira que o arquiteto mandou: traduz para o código
  // interno (igualdade exata; devolve só código e descrição comercial; 30 consultas por minuto).
  const { data } = await supabase.rpc("buscar_por_referencia", { p_texto: texto.slice(0, 60) });
  const codigos = ((data ?? []) as { codigo: string }[]).map((x) => x.codigo).slice(0, 5);
  const achados = await Promise.all(
    codigos.map((codigo) => buscarProdutos(supabase, { texto: codigo, limite: 1 })),
  );
  return achados.flatMap((a) => a.slice(0, 1));
}
