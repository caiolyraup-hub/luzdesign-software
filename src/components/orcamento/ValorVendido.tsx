"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { corrigirValorFechado } from "@/app/(app)/orcamentos/acoes-status";
import { useToast } from "@/components/ui/Toast";
import { formatarDataHora } from "@/lib/formatar";
import {
  exigeObservacao,
  lerValorBR,
  rotuloMotivoAjuste,
  textoDiferenca,
  valoresDiferentes,
  type MotivoAjuste,
} from "@/lib/orcamento/ajuste";
import { moedaCentavos } from "@/lib/orcamento/totais";
import { CamposAjuste } from "./CamposAjuste";

export interface AjusteView {
  id: number;
  valor_anterior: number | string;
  valor_novo: number | string;
  motivo: string | null;
  observacao: string | null;
  criado_em: string;
  usuarios: { nome: string } | { nome: string }[] | null;
}

const reais = (v: number | string) => moedaCentavos(Math.round(Number(v) * 100));

interface Props {
  orcamentoId: string;
  orcado: number;
  vendido: number;
  ajustes: AjusteView[];
}

/** Venda fechada: orçado x vendido, histórico das mudanças e correção do valor. */
export function ValorVendido({ orcamentoId, orcado, vendido, ajustes }: Props) {
  const router = useRouter();
  const { avisar } = useToast();
  const [corrigindo, setCorrigindo] = useState(false);
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState<MotivoAjuste | null>(null);
  const [obs, setObs] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const novo = lerValorBR(valor);

  async function salvar() {
    if (!(novo > 0)) return avisar("erro", "Informe o valor da venda.");
    if (!motivo) return avisar("erro", "Escolha o motivo.");
    if (exigeObservacao(motivo) && !obs.trim())
      return avisar("erro", "Explique em poucas palavras o que mudou.");
    setOcupado(true);
    const r = await corrigirValorFechado(orcamentoId, novo, motivo, obs).catch(() => ({
      ok: false as const,
      erro: "Perdi a conexão com o servidor. Tente de novo.",
    }));
    setOcupado(false);
    if (!r.ok) return avisar("erro", r.erro);
    setCorrigindo(false);
    setValor("");
    setMotivo(null);
    setObs("");
    avisar("sucesso", "Valor da venda corrigido.");
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <p className="text-lg text-emerald-800">Vendido por {reais(vendido)}.</p>
      {valoresDiferentes(orcado, vendido) ? (
        <p className="text-base">
          Orçado {reais(orcado)}: {textoDiferenca(orcado, vendido)}.
        </p>
      ) : null}
      {ajustes.length > 0 ? (
        <ul aria-label="Histórico do valor" className="space-y-1 text-base text-zinc-700">
          {ajustes.map((a) => {
            const quem = Array.isArray(a.usuarios) ? a.usuarios[0] : a.usuarios;
            return (
              <li key={a.id}>
                {formatarDataHora(a.criado_em)} · {quem?.nome ?? "Sistema"}:{" "}
                {reais(a.valor_anterior)} → {reais(a.valor_novo)} · {rotuloMotivoAjuste(a.motivo)}
                {a.observacao ? ` (${a.observacao})` : ""}
              </li>
            );
          })}
        </ul>
      ) : null}
      {!corrigindo ? (
        <button
          type="button"
          onClick={() => setCorrigindo(true)}
          className="min-h-11 rounded-lg border border-zinc-300 bg-white px-4 text-base"
        >
          Corrigir valor da venda
        </button>
      ) : (
        <div className="space-y-3 rounded-lg border-2 border-amber-700 bg-amber-50 p-4">
          <label className="block space-y-1">
            <span className="text-lg font-medium">Valor real da venda (R$)</span>
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              className="min-h-14 w-full rounded-lg border border-zinc-300 bg-white px-4 text-lg"
            />
          </label>
          {novo > 0 && valoresDiferentes(novo, vendido) ? (
            <CamposAjuste
              diferenca={textoDiferenca(orcado, novo)}
              motivo={motivo}
              onMotivo={setMotivo}
              observacao={obs}
              onObservacao={setObs}
            />
          ) : null}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setCorrigindo(false)}
              className="min-h-12 flex-1 rounded-lg border border-zinc-300 bg-white text-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={() => void salvar()}
              className="bg-primario text-sobre-primario min-h-12 flex-[2] rounded-lg text-lg font-semibold disabled:opacity-60"
            >
              {ocupado ? "Salvando..." : "Salvar correção"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
