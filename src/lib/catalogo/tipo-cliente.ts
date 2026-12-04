// O que o CLIENTE lê no PDF: o tipo do produto em poucas palavras ("Perfil de embutir", "Fita LED").
// Meio-termo entre só o código e a descrição inteira: nunca tem número, medida, potência, tensão,
// temperatura de cor, referência nem fabricante, para o documento não servir de lista de compra em
// outra loja. Só acrescenta palavras desta lista; nada do texto original é copiado.

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

type Regra = [RegExp, string];

const SOBREPOR = /\bSOBREPOR\b|\bSOB\b\.?|\bS\.|\bS\b/;
const EMBUTIR = /\bEMBUTIR\b|\bEMBUT\b|\bEMB\b|\bE\./;

/** Primeira regra que casar com a DESCRIÇÃO. A ordem importa (o mais específico primeiro). */
const REGRAS: Regra[] = [
  [/\bINTERRUPTOR\b/, "Interruptor"],
  [/\bVIDRO\b.*\bGLOBO\b|\bGLOBO\b.*\bVIDRO\b/, "Vidro globo"],
  [/\bPRESILHA\b/, "Presilha"],
  [/\bCONECTOR\b/, "Conector"],
  [/\bTRANSFORMADOR\b/, "Transformador"],
  [/\bFONTE\b/, "Fonte"],
  [/\bFITA\b/, "Fita LED"],
  [/\bLED\b.*\bDIC/, "Lâmpada LED dicroica"],
  [/\bLED\b.*\bG9\b/, "Lâmpada LED bipino"],
  [/^LED\b|\bLAMPADA\b/, "Lâmpada LED"],
  [/\bSPOT\b.*\bTRILHO\b/, "Spot para trilho"],
  [/\bSPOT\b.*(\bEMBUT|\bE\.)/, "Spot de embutir"],
  [/\bSPOT\b.*\bS\./, "Spot de sobrepor"],
  [/\bSPOT\b/, "Spot"],
  [/\bTRILHO\b/, "Trilho"],
  [/\bPENDENTE\b/, "Pendente"],
  [/\bARANDELA\b/, "Arandela"],
  [/\bBALIZADOR\b/, "Balizador"],
  [/\bESPETO\b/, "Espeto de jardim"],
  [/\bABAJUR\b/, "Abajur"],
  [/\bPLAFON\b/, "Plafon"],
];

const CATEGORIAS: Record<string, string> = {
  ABAJUR: "Abajur",
  ACESSORIO: "Acessório",
  ARANDELA: "Arandela",
  BALIZADOR: "Balizador",
  CONECTOR: "Conector",
  EMBUTIDO: "Luminária de embutir",
  ESPETO: "Espeto de jardim",
  "FITA LED": "Fita LED",
  FONTE: "Fonte",
  LED: "Lâmpada LED",
  PENDENTE: "Pendente",
  PERFIL: "Perfil de LED",
  PLAFON: "Plafon",
  PRESILHA: "Presilha",
  SPOT: "Spot",
  TRANSFORMADOR: "Transformador",
  TRILHO: "Trilho",
};

export function tipoParaCliente(descricao: string, categoria: string | null | undefined): string {
  const d = semAcento(descricao);
  const c = semAcento(categoria ?? "").trim();
  if (c === "PERFIL" || /\bPERFIL\b/.test(d)) {
    if (EMBUTIR.test(d)) return "Perfil de embutir";
    if (SOBREPOR.test(d)) return "Perfil de sobrepor";
    return "Perfil de LED";
  }
  for (const [regra, nome] of REGRAS) if (regra.test(d)) return nome;
  if (c === "EMBUTIDO" || /\bEMBUTIDO\b/.test(d)) return "Luminária de embutir";
  return CATEGORIAS[c] ?? "Produto de iluminação";
}
