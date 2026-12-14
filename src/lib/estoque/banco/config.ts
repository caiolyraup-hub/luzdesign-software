// Configuração do banco da loja: a conexão vem do ambiente (.env.local, fora do git) e o
// mapeamento de colunas vem de dados/estoque/mapeamento-banco.json (também fora do git).
import { z } from "zod";
import { CAMPOS_MAPEAVEIS, CAMPOS_OBRIGATORIOS } from "../tipos";

export interface ConexaoBanco {
  host: string;
  porta: number;
  /** Caminho (ou alias) do banco como o SERVIDOR Firebird o enxerga. */
  caminho: string;
  usuario: string;
  senha: string;
  /** Sistemas brasileiros costumam gravar em WIN1252. */
  charset: string;
  /** Só para banco com criptografia nativa do Firebird 3+. */
  chave?: string;
}

/** Lê a conexão das variáveis ESTOQUE_BANCO_*. A senha pode faltar (o comando pergunta). */
export function lerConexao(env: Record<string, string | undefined>): ConexaoBanco {
  const caminho = env.ESTOQUE_BANCO_CAMINHO?.trim();
  const usuario = env.ESTOQUE_BANCO_USUARIO?.trim();
  if (!caminho || !usuario)
    throw new Error("Preencha ESTOQUE_BANCO_CAMINHO e ESTOQUE_BANCO_USUARIO no .env.local.");
  const porta = Number(env.ESTOQUE_BANCO_PORTA || 3050);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535)
    throw new Error("ESTOQUE_BANCO_PORTA inválida.");
  return {
    host: env.ESTOQUE_BANCO_HOST?.trim() || "127.0.0.1",
    porta,
    caminho,
    usuario,
    senha: env.ESTOQUE_BANCO_SENHA ?? "",
    charset: env.ESTOQUE_BANCO_CHARSET?.trim() || "WIN1252",
    chave: env.ESTOQUE_BANCO_CHAVE || undefined,
  };
}

const IDENTIFICADOR = /^[A-Za-z][A-Za-z0-9_$]*$/;

/** Nomes entram direto no SQL: só letras, números, _ e $. */
export function identificador(nome: string): string {
  if (!IDENTIFICADOR.test(nome)) throw new Error(`Nome inválido de tabela ou coluna: "${nome}".`);
  return nome.toUpperCase();
}

const esquema = z
  .strictObject({
    /** Tabela de produtos; ou use `consulta` quando precisar de JOIN ou filtro. */
    tabela: z.string().optional(),
    consulta: z.string().optional(),
    /** Campo do sistema -> nome da coluna que a tabela ou a consulta devolve. */
    colunas: z.partialRecord(z.enum(CAMPOS_MAPEAVEIS), z.string()),
    /** Nome do grupo na loja -> categoria do catálogo (é o TIPO que o cliente lê no PDF). */
    categorias: z.record(z.string(), z.string()).optional(),
  })
  .refine((c) => Boolean(c.tabela) !== Boolean(c.consulta), {
    message: 'Informe "tabela" OU "consulta" (só uma das duas).',
  })
  .refine((c) => CAMPOS_OBRIGATORIOS.every((campo) => c.colunas[campo]), {
    message: `Mapeie em "colunas": ${CAMPOS_OBRIGATORIOS.join(", ")}.`,
  });

export type ConfigBanco = z.infer<typeof esquema>;

export function lerConfigBanco(texto: string): ConfigBanco {
  const lido = esquema.safeParse(JSON.parse(texto));
  if (!lido.success)
    throw new Error(`Mapeamento inválido: ${lido.error.issues.map((i) => i.message).join(" ")}`);
  return lido.data;
}

/**
 * A consulta de produtos. A proteção de verdade contra escrita é a transação somente leitura
 * (firebird.ts); aqui só se recusa o que claramente não é um SELECT único.
 */
export function montarConsulta(config: ConfigBanco): string {
  if (config.consulta) {
    const sql = config.consulta.trim().replace(/;$/, "");
    if (!/^select\s/i.test(sql) || sql.includes(";"))
      throw new Error('"consulta" precisa ser um único SELECT.');
    return sql;
  }
  const colunas = [...new Set(Object.values(config.colunas).map((c) => identificador(c!)))];
  return `SELECT ${colunas.join(", ")} FROM ${identificador(config.tabela!)}`;
}
