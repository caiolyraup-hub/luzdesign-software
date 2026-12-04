// Diferença entre o orçado e o vendido: motivos e textos (a regra de verdade está no banco).
import { moedaCentavos } from "./totais";

export const MOTIVOS_AJUSTE = [
  { valor: "desconto_avista", rotulo: "Desconto à vista" },
  { valor: "desconto_negociado", rotulo: "Desconto negociado" },
  { valor: "mudou_itens", rotulo: "Mudou item ou quantidade" },
  { valor: "outro", rotulo: "Outro motivo" },
] as const;
export type MotivoAjuste = (typeof MOTIVOS_AJUSTE)[number]["valor"];

export const ehMotivoAjuste = (v: unknown): v is MotivoAjuste =>
  MOTIVOS_AJUSTE.some((m) => m.valor === v);

export const rotuloMotivoAjuste = (v: string | null | undefined) =>
  MOTIVOS_AJUSTE.find((m) => m.valor === v)?.rotulo ?? "Motivo não informado";

export const exigeObservacao = (m: MotivoAjuste | null) => m === "mudou_itens" || m === "outro";

const centavos = (v: number) => Math.round(v * 100);

export const valoresDiferentes = (a: number, b: number) => centavos(a) !== centavos(b);

/** "R$ 2.400,00 a menos (18,2%)". */
export function textoDiferenca(orcado: number, vendido: number): string {
  const d = centavos(vendido) - centavos(orcado);
  if (d === 0) return "sem diferença";
  const pct =
    orcado > 0
      ? ` (${((Math.abs(d) / centavos(orcado)) * 100).toFixed(1).replace(".", ",")}%)`
      : "";
  return `${moedaCentavos(Math.abs(d))} a ${d < 0 ? "menos" : "mais"}${pct}`;
}

/** "10.800,00" ou "10800.5" digitado no celular -> número; NaN se não for número. */
export function lerValorBR(texto: string): number {
  const t = texto.trim().replace(/[R$\s]/g, "");
  if (!t) return NaN;
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  // sem vírgula: ponto seguido de 3 dígitos é separador de milhar ("10.800")
  return Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t);
}
