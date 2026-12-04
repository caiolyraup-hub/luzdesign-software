import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adicionarDiasISO } from "@/lib/formatar";
import type { Periodo } from "@/lib/metricas/periodo";
import { rotuloMotivoAjuste, textoDiferenca, valoresDiferentes } from "@/lib/orcamento/ajuste";
import { moedaCentavos } from "@/lib/orcamento/totais";

interface Linha {
  id: string;
  numero: string;
  valor_total: number | string;
  valor_fechado: number | string;
  vendedora_id: string;
  clientes: { nome: string } | { nome: string }[] | null;
}

const um = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);
const reais = (v: number) => moedaCentavos(Math.round(v * 100));

/** Painel da gerência: vendas fechadas no período por um valor diferente do orçado. */
export async function VendasAjustadas({
  supabase,
  periodo,
  vendedora,
}: {
  supabase: SupabaseClient;
  periodo: Periodo;
  vendedora: string | null;
}) {
  let consulta = supabase
    .from("orcamentos_reais")
    .select("id, numero, valor_total, valor_fechado, vendedora_id, clientes(nome)")
    .eq("status", "fechado")
    // datas de Maceió (UTC-3, sem horário de verão)
    .gte("fechado_em", `${periodo.inicio}T00:00:00-03:00`)
    .lt("fechado_em", `${adicionarDiasISO(periodo.fim, 1)}T00:00:00-03:00`)
    .order("fechado_em", { ascending: false });
  if (vendedora) consulta = consulta.eq("vendedora_id", vendedora);
  const { data } = await consulta;
  const linhas = ((data ?? []) as unknown as Linha[]).filter((l) =>
    valoresDiferentes(Number(l.valor_total), Number(l.valor_fechado)),
  );
  if (linhas.length === 0) return null;

  // Sem a tabela de ajustes (migration ainda não aplicada), os motivos aparecem como não informados.
  const { data: ajustes } = await supabase
    .from("orcamento_ajustes")
    .select("orcamento_id, motivo, observacao")
    .in(
      "orcamento_id",
      linhas.map((l) => l.id),
    )
    .order("id");
  const motivo = new Map(
    (
      (ajustes ?? []) as {
        orcamento_id: string;
        motivo: string | null;
        observacao: string | null;
      }[]
    ).map((a) => [a.orcamento_id, a]),
  );
  const soma = linhas.reduce((s, l) => s + Number(l.valor_fechado) - Number(l.valor_total), 0);

  return (
    <section
      aria-label="Vendas com valor diferente do orçado"
      className="space-y-2 rounded-lg border border-zinc-300 p-4"
    >
      <h2 className="text-xl font-semibold">Vendido por valor diferente do orçado</h2>
      <p className="text-base text-zinc-600">
        {linhas.length} {linhas.length === 1 ? "venda" : "vendas"} · {reais(Math.abs(soma))} a{" "}
        {soma < 0 ? "menos" : "mais"} no total
      </p>
      <ul className="divide-y divide-zinc-200">
        {linhas.map((l) => {
          const a = motivo.get(l.id);
          return (
            <li key={l.id}>
              <Link href={`/orcamentos/${l.id}`} className="block min-h-11 py-2 text-base">
                <span className="block font-medium">
                  {l.numero} · {um(l.clientes)?.nome ?? "Sem cliente"}
                </span>
                <span className="block">
                  Orçado {reais(Number(l.valor_total))} · vendido {reais(Number(l.valor_fechado))}:{" "}
                  {textoDiferenca(Number(l.valor_total), Number(l.valor_fechado))}
                </span>
                <span className="block text-zinc-600">
                  {rotuloMotivoAjuste(a?.motivo)}
                  {a?.observacao ? ` (${a.observacao})` : ""}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
