import { describe, expect, it } from "vitest";
import { conferirCarga } from "./conferencia";
import { lerConexao, lerConfigBanco, montarConsulta } from "./config";
import type { FonteEstoque, LinhaBanco } from "./fonte";
import { lerCargaDoBanco } from "./leitor";

const config = lerConfigBanco(
  JSON.stringify({
    tabela: "produto",
    colunas: {
      codigo: "cod",
      descricao: "nome",
      preco_unitario: "venda",
      categoria: "grupo",
      estoque_disponivel: "saldo",
      marca: "fabricante",
    },
    categorias: { "ILUM. EMBUTIR": "EMBUTIDO" },
  }),
);

const fonte = (linhas: LinhaBanco[]) =>
  ({ consultar: async () => linhas }) as unknown as FonteEstoque;

const linha = (extra: LinhaBanco = {}): LinhaBanco => ({
  COD: "004222",
  NOME: "  FITA LED 2M GH 232 30W   ",
  VENDA: 12.375,
  GRUPO: "Ilum. Embutir",
  SALDO: -3,
  FABRICANTE: "MB",
  ...extra,
});

describe("leitor do banco da loja", () => {
  it("monta o SELECT só com as colunas mapeadas", () => {
    expect(montarConsulta(config)).toBe(
      "SELECT COD, NOME, VENDA, GRUPO, SALDO, FABRICANTE FROM PRODUTO",
    );
  });

  it("converte a linha: código sem zeros, preço em centavos, saldo negativo vira zero", async () => {
    const carga = await lerCargaDoBanco(fonte([linha()]), config);
    expect(carga.erros).toEqual([]);
    expect(carga.produtos).toEqual([
      {
        codigo: "4222",
        descricao: "FITA LED 2M GH 232 30W",
        preco_unitario: 12.38,
        categoria: "EMBUTIDO",
        marca: "MB",
        estoque_disponivel: 0,
      },
    ]);
  });

  it("linha inválida vira erro, mas o código conta como presente", async () => {
    const carga = await lerCargaDoBanco(
      fonte([linha(), linha({ COD: 5, VENDA: null }), linha({ COD: "ABC1" })]),
      config,
    );
    expect(carga.produtos).toHaveLength(1);
    expect(carga.erros.map((e) => e.linha)).toEqual([2, 3]);
    expect(carga.codigosVistos).toEqual(["4222", "5", "ABC1"]);
  });

  it("avisa quando a coluna mapeada não existe", async () => {
    await expect(lerCargaDoBanco(fonte([{ COD: "1" }]), config)).rejects.toThrow(/NOME|nome/);
  });

  it("recusa consulta que não é um único SELECT e nome com caractere estranho", () => {
    const colunas = { codigo: "a", descricao: "b", preco_unitario: "c" };
    for (const consulta of ["DELETE FROM produto", "SELECT 1 FROM x; DROP TABLE x"])
      expect(() => montarConsulta({ consulta, colunas })).toThrow();
    expect(() => montarConsulta({ tabela: "x; drop", colunas })).toThrow();
    expect(() => lerConfigBanco(JSON.stringify({ tabela: "p", colunas: {} }))).toThrow();
  });

  it("conexão: exige caminho e usuário; padrões de porta e charset", () => {
    expect(() => lerConexao({})).toThrow();
    expect(
      lerConexao({ ESTOQUE_BANCO_CAMINHO: "C:/loja.fdb", ESTOQUE_BANCO_USUARIO: "leitura" }),
    ).toMatchObject({ host: "127.0.0.1", porta: 3050, charset: "WIN1252", senha: "" });
  });

  it("conferência: preço acima de 20%, troca de categoria e código orçado fora do banco", () => {
    const antigo = {
      descricao: "Antigo",
      preco_unitario: 100,
      categoria: "SPOT",
      unidade: "un" as const,
      estoque_disponivel: null,
      ativo: true,
    };
    const r = conferirCarga(
      [
        { codigo: "1", descricao: "x", preco_unitario: 150, categoria: "LED" },
        { codigo: "2", descricao: "y", preco_unitario: 10 },
      ],
      ["1", "2"],
      new Map([["1", antigo]]),
      ["1", "9", "9"],
    );
    expect(r.precos).toEqual([{ codigo: "1", descricao: "Antigo", de: 100, para: 150 }]);
    expect(r.categorias).toEqual([{ codigo: "1", de: "SPOT", para: "LED" }]);
    expect(r.novosSemCategoria).toEqual(["2"]);
    expect(r.orcadosForaDoBanco).toEqual(["9"]);
  });
});
