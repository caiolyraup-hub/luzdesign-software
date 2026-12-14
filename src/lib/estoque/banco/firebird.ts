// Único arquivo que conhece o Firebird. Abre UMA transação somente leitura e nunca grava.
// Usado só pelo comando `pnpm estoque:banco`, na máquina que alcança o banco da loja
// (o site na Vercel não se conecta a ele).
import Firebird from "node-firebird";
import { identificador, type ConexaoBanco } from "./config";
import type { FonteEstoque, LinhaBanco } from "./fonte";

const TEMPO_LIMITE_MS = 15_000;

/** Mensagem de erro sem a senha nem a chave. */
function semSegredos(e: unknown, conexao: ConexaoBanco): Error {
  let texto = e instanceof Error ? e.message : String(e);
  for (const segredo of [conexao.senha, conexao.chave])
    if (segredo) texto = texto.split(segredo).join("***");
  return new Error(`Banco da loja: ${texto}`);
}

export async function abrirFirebird(conexao: ConexaoBanco): Promise<FonteEstoque> {
  try {
    const db = await Firebird.attachAsync({
      host: conexao.host,
      port: conexao.porta,
      database: conexao.caminho,
      user: conexao.usuario,
      password: conexao.senha,
      encoding: conexao.charset as Firebird.SupportedCharacterSet,
      dbCryptConfig: conexao.chave,
      blobAsText: true,
      connectTimeout: TEMPO_LIMITE_MS,
    });
    const tx = await db.transactionAsync({
      isolation: Firebird.ISOLATION_REPEATABLE_READ,
      readOnly: true,
    });

    const consultar = async (sql: string, parametros: string[] = []): Promise<LinhaBanco[]> => {
      try {
        return await tx.queryAsync<LinhaBanco>(sql, parametros);
      } catch (e) {
        throw semSegredos(e, conexao);
      }
    };
    const nomes = (linhas: LinhaBanco[]) => linhas.map((l) => String(l.NOME).trim());

    return {
      consultar,
      async tabelas() {
        return nomes(
          await consultar(
            "SELECT RDB$RELATION_NAME AS NOME FROM RDB$RELATIONS " +
              "WHERE COALESCE(RDB$SYSTEM_FLAG, 0) = 0 ORDER BY 1",
          ),
        );
      },
      async colunas(tabela) {
        return nomes(
          await consultar(
            "SELECT RDB$FIELD_NAME AS NOME FROM RDB$RELATION_FIELDS " +
              "WHERE RDB$RELATION_NAME = ? ORDER BY RDB$FIELD_POSITION",
            [identificador(tabela)],
          ),
        );
      },
      async contar(tabela) {
        const [l] = await consultar(`SELECT COUNT(*) AS N FROM ${identificador(tabela)}`);
        return Number(l.N);
      },
      amostra(tabela, linhas) {
        const n = Math.min(Math.max(Math.trunc(linhas), 1), 20);
        return consultar(`SELECT FIRST ${n} * FROM ${identificador(tabela)}`);
      },
      async fechar() {
        await tx.commitAsync().catch(() => undefined);
        await db.detachAsync().catch(() => undefined);
      },
    };
  } catch (e) {
    throw semSegredos(e, conexao);
  }
}
