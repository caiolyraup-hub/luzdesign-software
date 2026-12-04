"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { criarOrcamentoRapido } from "@/app/(app)/orcamentos/acoes";
import { ArquitetoSeletor } from "@/components/arquitetos/ArquitetoSeletor";
import {
  OPCOES_PRAZO,
  OPCOES_TIPO_CLIENTE,
  validarFormularioRapido,
  type ErrosCampos,
} from "@/lib/orcamento/perguntas";
import { CardsUnico } from "./Cards";

const campo = "min-h-14 w-full rounded-lg border border-zinc-300 bg-white px-4 text-lg";
const longo = "min-h-24 w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-lg";

function Erro({ texto }: { texto?: string }) {
  return texto ? (
    <p role="alert" className="text-base text-red-700">
      {texto}
    </p>
  ) : null;
}

/** Novo orçamento numa tela só: o obrigatório à vista, o opcional recolhido. */
export function FormularioRapido() {
  const router = useRouter();
  const [r, setR] = useState<Record<string, unknown>>({ tipo_cliente: "final" });
  const [erros, setErros] = useState<ErrosCampos>({});
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  const texto = (c: string) => (typeof r[c] === "string" ? (r[c] as string) : "");
  function mudar(patch: Record<string, unknown>) {
    setR((a) => ({ ...a, ...patch }));
    setErros((e) => {
      const novo = { ...e };
      for (const k of Object.keys(patch)) delete novo[k];
      return novo;
    });
    setErro(null);
  }

  const tipo = texto("tipo_cliente");
  const indicado = r.indicacao_arquiteto === true;

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    const local = validarFormularioRapido(r);
    if (!local.ok) {
      setErros(local.erros);
      return setErro(Object.values(local.erros)[0] ?? "Confira os campos.");
    }
    setCriando(true);
    try {
      const resposta = await criarOrcamentoRapido(r);
      if (resposta.ok) return router.push(`/orcamentos/${resposta.id}/revisao`);
      // O rascunho já existe: continua nele, sem criar outro.
      if (resposta.id) return router.push(`/orcamentos/${resposta.id}/editar`);
      setErros(resposta.erros ?? {});
      setErro(resposta.erro);
    } catch {
      setErro("Sem internet ou conexão instável. O que você digitou continua aqui.");
    }
    setCriando(false);
  }

  const arquiteto = (
    <ArquitetoSeletor
      rotulo={tipo === "arquiteto" ? "Arquiteto(a)" : "Qual arquiteto(a) indicou?"}
      valor={
        texto("arquiteto_indicador")
          ? { id: texto("arquiteto_id") || null, nome: texto("arquiteto_indicador") }
          : null
      }
      onEscolher={(a) =>
        mudar({ arquiteto_id: a?.id ?? null, arquiteto_indicador: a?.nome ?? null })
      }
      erro={erros.arquiteto_indicador}
    />
  );

  return (
    <form onSubmit={criar} noValidate className="space-y-5">
      <h1 className="text-2xl font-semibold">Novo orçamento</h1>

      <label className="block space-y-1">
        <span className="text-lg font-medium">Nome do cliente</span>
        <input
          name="cliente_nome"
          autoFocus
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          value={texto("cliente_nome")}
          onChange={(e) => mudar({ cliente_nome: e.target.value })}
          className={campo}
        />
        <Erro texto={erros.cliente_nome} />
      </label>

      <label className="block space-y-1">
        <span className="text-lg font-medium">WhatsApp, com DDD</span>
        <input
          name="cliente_whatsapp"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="(82) 99999-1234"
          value={texto("cliente_whatsapp")}
          onChange={(e) => mudar({ cliente_whatsapp: e.target.value })}
          className={campo}
        />
        <Erro texto={erros.cliente_whatsapp} />
      </label>

      <div className="space-y-2">
        <p className="text-lg font-medium">Tipo de cliente</p>
        <CardsUnico
          nome="Tipo de cliente"
          colunas={2}
          opcoes={OPCOES_TIPO_CLIENTE}
          valor={tipo}
          onChange={(v) => mudar({ tipo_cliente: v })}
        />
        <Erro texto={erros.tipo_cliente} />
        {tipo === "arquiteto" ? arquiteto : null}
      </div>

      <div className="space-y-2">
        <p className="text-lg font-medium">Prazo</p>
        <CardsUnico
          nome="Prazo"
          colunas={2}
          opcoes={OPCOES_PRAZO}
          valor={texto("prazo")}
          onChange={(v) => mudar({ prazo: v })}
        />
        <Erro texto={erros.prazo} />
      </div>

      <details className="rounded-lg border border-zinc-300 px-4">
        <summary className="flex min-h-14 cursor-pointer items-center text-lg font-medium">
          Mais detalhes (opcional)
        </summary>
        <div className="space-y-4 pb-4">
          {tipo !== "arquiteto" ? (
            <>
              <label className="flex min-h-12 items-center gap-3 text-lg">
                <input
                  type="checkbox"
                  checked={indicado}
                  onChange={(e) => mudar({ indicacao_arquiteto: e.target.checked })}
                  className="size-6"
                />
                Veio indicado por arquiteto(a)
              </label>
              {indicado ? arquiteto : null}
            </>
          ) : null}
          <label className="block space-y-1">
            <span className="text-lg">Endereço da obra</span>
            <input
              value={texto("endereco")}
              onChange={(e) => mudar({ endereco: e.target.value })}
              className={campo}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-lg">O que o cliente pediu</span>
            <textarea
              value={texto("pedido_cliente")}
              onChange={(e) => mudar({ pedido_cliente: e.target.value })}
              className={longo}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-lg">Quanto quer investir</span>
            <input
              value={texto("faixa_investimento")}
              onChange={(e) => mudar({ faixa_investimento: e.target.value })}
              className={campo}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-lg">Observações</span>
            <textarea
              value={texto("observacoes")}
              onChange={(e) => mudar({ observacoes: e.target.value })}
              className={longo}
            />
          </label>
        </div>
      </details>

      {erro ? (
        <p role="alert" className="text-lg text-red-700">
          {erro}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={criando}
        className="bg-primario text-sobre-primario min-h-14 w-full rounded-lg text-lg font-semibold disabled:opacity-60"
      >
        {criando ? "Criando..." : "Escolher produtos"}
      </button>
      <Link
        href="/orcamentos/novo?completo=1"
        className="block py-2 text-center text-base underline"
      >
        Preencher uma pergunta por tela
      </Link>
    </form>
  );
}
