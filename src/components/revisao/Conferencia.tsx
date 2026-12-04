"use client";

import { tipoParaCliente } from "@/lib/catalogo/tipo-cliente";
import { totaisPorProduto } from "@/lib/orcamento/conferencia";
import { agruparPorAmbiente, type ItemRevisao } from "@/lib/orcamento/itens";
import { textoAvulsoCurto } from "@/lib/pdf/dados";
import { moedaCentavos, subtotalCentavos } from "@/lib/orcamento/totais";

interface Props {
  itens: ItemRevisao[];
  ambientes: string[];
  totalCentavos: number;
  onVoltar: () => void;
  onGerar: () => void;
}

const qtd = (n: number, unidade: string) => `${String(n).replace(".", ",")} ${unidade}`;

/** Última olhada antes de gerar: quantidades por ambiente e a soma de cada produto. */
export function Conferencia({ itens, ambientes, totalCentavos, onVoltar, onGerar }: Props) {
  const grupos = agruparPorAmbiente(itens, ambientes).filter((g) => g.itens.length > 0);
  const totais = totaisPorProduto(itens);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conferencia-titulo"
      className="fixed inset-0 z-40 flex flex-col bg-white"
    >
      <div className="border-b border-zinc-200 px-4 py-3">
        <h2 id="conferencia-titulo" className="text-2xl font-semibold">
          Confira as quantidades
        </h2>
        <p className="text-base text-zinc-600">
          {totais.length} {totais.length === 1 ? "produto" : "produtos"} ·{" "}
          {moedaCentavos(totalCentavos)}
        </p>
      </div>
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <section aria-label="Total por produto" className="space-y-2">
          <h3 className="text-lg font-semibold">Total por produto</h3>
          <ul className="divide-y divide-zinc-200 rounded-lg border-2 border-zinc-300">
            {totais.map((t) => (
              <li key={t.chave} className="flex items-start gap-3 p-3">
                <span className="w-20 shrink-0 text-xl font-semibold">
                  {qtd(t.quantidade, t.unidade)}
                </span>
                <span className="min-w-0 text-base">
                  <span className="block font-medium">
                    {t.codigo ? `${t.codigo} · ` : ""}
                    {t.descricao}
                  </span>
                  <span className="block text-zinc-600">
                    O cliente vê:{" "}
                    {t.codigo
                      ? `${t.codigo} · ${tipoParaCliente(
                          t.descricao,
                          itens.find((i) => i.codigo === t.codigo)?.categoria,
                        )}`
                      : textoAvulsoCurto(t.descricao)}
                    {t.ambientes > 1 ? ` · em ${t.ambientes} ambientes` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
        {grupos.length > 1 ? (
          <section aria-label="Por ambiente" className="space-y-3">
            <h3 className="text-lg font-semibold">Por ambiente</h3>
            {grupos.map((g) => (
              <div key={g.nome}>
                <p className="text-base font-semibold">{g.nome}</p>
                <ul>
                  {g.itens.map((i) => (
                    <li key={i.id} className="flex justify-between gap-3 text-base">
                      <span>
                        {qtd(i.quantidade, i.unidade)} · {i.codigo ?? i.descricao}
                      </span>
                      <span>{moedaCentavos(subtotalCentavos(i.preco, i.quantidade))}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ) : null}
      </div>
      <div className="border-t border-zinc-200 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-3xl gap-3">
          <button
            type="button"
            onClick={onVoltar}
            className="min-h-14 flex-1 rounded-lg border border-zinc-300 text-lg font-semibold"
          >
            Corrigir
          </button>
          <button
            type="button"
            onClick={onGerar}
            className="bg-primario text-sobre-primario min-h-14 flex-[2] rounded-lg text-lg font-semibold"
          >
            Conferi, gerar
          </button>
        </div>
      </div>
    </div>
  );
}
