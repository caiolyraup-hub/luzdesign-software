"use client";

import { exigeObservacao, MOTIVOS_AJUSTE, type MotivoAjuste } from "@/lib/orcamento/ajuste";

interface Props {
  diferenca: string;
  motivo: MotivoAjuste | null;
  onMotivo: (m: MotivoAjuste) => void;
  observacao: string;
  onObservacao: (t: string) => void;
}

/** Aparece só quando o valor vendido é diferente do orçado: o motivo fica registrado. */
export function CamposAjuste(p: Props) {
  return (
    <div className="space-y-2">
      <p className="text-lg font-medium">{p.diferenca} que o orçado. Por quê?</p>
      <div role="radiogroup" aria-label="Motivo da diferença" className="grid grid-cols-2 gap-2">
        {MOTIVOS_AJUSTE.map((m) => (
          <button
            key={m.valor}
            type="button"
            role="radio"
            aria-checked={p.motivo === m.valor}
            onClick={() => p.onMotivo(m.valor)}
            className={`min-h-12 rounded-lg border-2 bg-white px-3 text-left text-base ${
              p.motivo === m.valor ? "border-amber-700 font-semibold" : "border-zinc-300"
            }`}
          >
            {m.rotulo}
          </button>
        ))}
      </div>
      <input
        type="text"
        aria-label="Observação sobre a diferença"
        maxLength={500}
        placeholder={
          exigeObservacao(p.motivo) ? "O que mudou? (obrigatório)" : "Observação (opcional)"
        }
        value={p.observacao}
        onChange={(e) => p.onObservacao(e.target.value)}
        className="min-h-12 w-full rounded-lg border border-zinc-300 bg-white px-3 text-lg"
      />
    </div>
  );
}
