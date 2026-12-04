import { describe, expect, it } from "vitest";
import { confereComOSalvo, retratoDosItens, totaisPorProduto } from "./conferencia";
import { criarFila } from "./fila";
import type { ItemRevisao } from "./itens";

const adiar = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("fila de alterações", () => {
  it("executa na ordem e gerar só roda depois de tudo salvo", async () => {
    const fila = criarFila();
    const ordem: string[] = [];
    void fila.enfileirar(async () => {
      await adiar(20);
      ordem.push("adicionar");
    });
    void fila.enfileirar(async () => {
      await adiar(1);
      ordem.push("quantidade");
    });
    await fila.vazia();
    ordem.push("gerar");
    expect(ordem).toEqual(["adicionar", "quantidade", "gerar"]);
    expect(fila.pendentes()).toBe(0);
  });

  it("uma falha não trava a fila, e quem entra durante a espera também é aguardado", async () => {
    const fila = criarFila();
    const ordem: string[] = [];
    const falha = fila.enfileirar(async () => {
      await adiar(10);
      throw new Error("sem internet");
    });
    falha.catch(() => ordem.push("falhou"));
    const espera = fila.vazia().then(() => ordem.push("vazia"));
    void fila.enfileirar(async () => {
      await adiar(10);
      ordem.push("depois");
    });
    await espera;
    expect(ordem).toEqual(["falhou", "depois", "vazia"]);
  });
});

describe("conferência antes de gerar", () => {
  const item = (id: string, codigo: string | null, quantidade: number, ambiente = "Sala") =>
    ({
      id,
      codigo,
      avulso: codigo === null,
      descricao: `d${id}`,
      unidade: "un",
      quantidade,
      ambiente,
    }) as ItemRevisao;

  it("recusa quando o salvo não é o que foi conferido", () => {
    const tela = retratoDosItens([item("a", "1", 2), item("b", "2", 1)]);
    expect(confereComOSalvo(tela, [item("b", "2", 1), item("a", "1", 2)])).toBe(true);
    expect(confereComOSalvo(tela, [item("a", "1", 3), item("b", "2", 1)])).toBe(false);
    expect(confereComOSalvo(tela, [item("a", "1", 2)])).toBe(false);
    expect(confereComOSalvo(tela, [item("a", "1", 2), item("c", "2", 1)])).toBe(false);
  });

  it("soma o mesmo código de ambientes diferentes; avulsos ficam separados", () => {
    const t = totaisPorProduto([
      item("a", "10341", 1, "Sala"),
      item("b", "10341", 2, "Cozinha"),
      item("c", null, 1),
      item("d", null, 1),
    ]);
    expect(t).toHaveLength(3);
    expect(t[0]).toMatchObject({ codigo: "10341", quantidade: 3, ambientes: 2 });
  });
});
