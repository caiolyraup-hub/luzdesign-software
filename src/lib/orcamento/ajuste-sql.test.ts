// Registro da diferença entre orçado e vendido, num Postgres local com as migrations reais.
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comoUsuario, criarBancoLocal } from "../testes/banco-local";
import { lerValorBR, textoDiferenca } from "./ajuste";

const ALINE = "00000000-0000-0000-0000-00000000000a";
const KELY = "00000000-0000-0000-0000-00000000000b";
const GERENTE = "00000000-0000-0000-0000-00000000000c";
const CLI = "00000000-0000-0000-0000-0000000000c1";
const E3 = "00000000-0000-0000-0000-0000000000a1";
const IGUAL = "00000000-0000-0000-0000-0000000000a2";
let db: PGlite;

const ajustes = async (orc: string) =>
  (
    await db.query<Record<string, unknown>>(
      "select usuario_id, valor_orcado::float o, valor_anterior::float a, valor_novo::float n, motivo, observacao from orcamento_ajustes where orcamento_id = $1 order by id",
      [orc],
    )
  ).rows;

beforeAll(async () => {
  db = await criarBancoLocal();
  await db.exec(`
    insert into auth.users values ('${ALINE}'), ('${KELY}'), ('${GERENTE}');
    insert into usuarios values
      ('${ALINE}', 'Aline', 'a@x', 'vendedora'),
      ('${KELY}', 'Kely', 'k@x', 'vendedora'),
      ('${GERENTE}', 'Gerência', 'g@x', 'gerente');
    insert into clientes (id, vendedora_id, nome) values ('${CLI}', '${ALINE}', 'E3 Digital');
    insert into orcamentos (id, vendedora_id, cliente_id, status, valor_total, enviado_em) values
      ('${E3}', '${ALINE}', '${CLI}', 'enviado', 13200, now()),
      ('${IGUAL}', '${ALINE}', '${CLI}', 'enviado', 500, now());
    update configuracoes_comissao set percentual_vendedora_padrao = 2;
  `);
}, 60_000);

afterAll(async () => {
  await db.close();
});

const fechar = (quem: string, valor: number, motivo: string | null, obs: string | null = null) =>
  comoUsuario(db, quem, "select fechar_com_ajuste($1, $2, $3, $4)", [E3, valor, motivo, obs]);
const corrigir = (quem: string, valor: number, motivo: string, obs: string | null = null) =>
  comoUsuario(db, quem, "select corrigir_valor_fechado($1, $2, $3, $4)", [E3, valor, motivo, obs]);

describe("ajuste do valor vendido", () => {
  it("fechar pelo valor orçado não registra ajuste", async () => {
    await comoUsuario(db, ALINE, "select mudar_status_orcamento($1, 'fechado', 500)", [IGUAL]);
    expect(await ajustes(IGUAL)).toEqual([]);
  });

  it("valor diferente exige motivo (e explicação quando mudou item)", async () => {
    await expect(fechar(ALINE, 10800, null)).rejects.toThrow(/MOTIVO_AJUSTE_OBRIGATORIO/);
    await expect(fechar(ALINE, 10800, "outro", " ")).rejects.toThrow(
      /OBSERVACAO_AJUSTE_OBRIGATORIA/,
    );
    await expect(fechar(KELY, 10800, "desconto_negociado")).rejects.toThrow();
    await fechar(ALINE, 10800, "desconto_negociado");
    expect(await ajustes(E3)).toEqual([
      {
        usuario_id: ALINE,
        o: 13200,
        a: 13200,
        n: 10800,
        motivo: "desconto_negociado",
        observacao: null,
      },
    ]);
  });

  it("corrigir depois de fechado guarda o histórico e a comissão a pagar acompanha", async () => {
    await expect(corrigir(KELY, 9000, "desconto_negociado")).rejects.toThrow(/SEM_PERMISSAO/);
    await expect(corrigir(ALINE, 10800, "desconto_negociado")).rejects.toThrow(/MESMO_VALOR/);
    await corrigir(GERENTE, 9000, "mudou_itens", "tirou 2 perfis");
    const h = await ajustes(E3);
    expect(h).toHaveLength(2);
    expect(h[1]).toMatchObject({ usuario_id: GERENTE, a: 10800, n: 9000, motivo: "mudou_itens" });
    const c = await db.query<{ base: string; valor: string }>(
      "select base::text, valor::text from comissoes where orcamento_id = $1",
      [E3],
    );
    expect(c.rows).toEqual([{ base: "9000.00", valor: "180.00" }]);
  });

  it("outra vendedora não lê o histórico e ninguém escreve nele à mão", async () => {
    const r = await comoUsuario(db, KELY, "select count(*)::int n from orcamento_ajustes", []);
    expect((r as { rows: { n: number }[] }).rows[0].n).toBe(0);
    await expect(comoUsuario(db, ALINE, "delete from orcamento_ajustes", [])).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("textos do ajuste", () => {
  it("lê o valor digitado e descreve a diferença", () => {
    expect(lerValorBR("10.800")).toBe(10800);
    expect(lerValorBR("R$ 10.800,50")).toBe(10800.5);
    expect(lerValorBR("1713.6")).toBe(1713.6);
    expect(lerValorBR("abc")).toBeNaN();
    expect(textoDiferenca(13200, 10800).replace(/\s/g, " ")).toBe("R$ 2.400,00 a menos (18,2%)");
  });
});
