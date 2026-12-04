import { describe, expect, it } from "vitest";
import { tipoParaCliente } from "./tipo-cliente";

describe("tipo do produto no PDF do cliente", () => {
  it.each([
    ["PERFIL DE EMBUTIR 3 M PRETO", "PERFIL", "Perfil de embutir"],
    ["PERFIL 3MTS E. BR", "PERFIL", "Perfil de embutir"],
    ["PERFIL S. 2MTS BR", "PERFIL", "Perfil de sobrepor"],
    ["PERFIL SOB. 2M", "PERFIL", "Perfil de sobrepor"],
    ["Perfil de alumínio de sobrepor, 2 m", "PERFIL", "Perfil de sobrepor"],
    ["PERFIL 300 BR", "PERFIL", "Perfil de LED"],
    ["MT FITA 15W 12V 3.0K IP66", "FITA LED", "Fita LED"],
    ["Fonte de alimentação 150 W", "FONTE", "Fonte"],
    ["LED DIC.4,8W 3K", "LED", "Lâmpada LED dicroica"],
    ["LED P20 7W 4.0K", "LED", "Lâmpada LED"],
    ["EMBUTIDO DEEP 17W BR 4K", "EMBUTIDO", "Luminária de embutir"],
    ["SPOT P/ TRILHO 5W 3.0K", "SPOT", "Spot para trilho"],
    ["VIDRO 12CM GLOBO LEITOSO", "ACESSÓRIO", "Vidro globo"],
    ["INTERRUPTOR LIGA DESLIGA PT", "ACESSÓRIO", "Interruptor"],
    ["ITEM NOVO SEM REGRA 99W", null, "Produto de iluminação"],
    ["COISA 99W", "CATEGORIA NOVA 99", "Produto de iluminação"],
  ])("%s -> %s", (descricao, categoria, esperado) => {
    expect(tipoParaCliente(descricao, categoria)).toBe(esperado);
  });

  it("nunca leva número (medida, potência, tensão ou referência) para o cliente", () => {
    for (const d of ["LED AR70 3K", "EMBUTIDO AR111", "ARANDELA G9", "30865/3000 BOB EMBUTIR 3MTS"])
      expect(tipoParaCliente(d, "LED")).not.toMatch(/\d/);
  });
});
