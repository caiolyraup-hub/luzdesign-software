import { ehGerencia } from "@/lib/dominio";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { StatusOrcamento } from "@/lib/dominio";
import { BadgeStatus } from "@/components/BadgeStatus";
import type { AjusteView } from "@/components/orcamento/ValorVendido";
import { StatusAcoes } from "@/components/orcamento/StatusAcoes";
import { ValorVendido } from "@/components/orcamento/ValorVendido";
import { CompartilharPdf } from "@/components/orcamento/CompartilharPdf";
import { EnvioAposAcao } from "@/components/orcamento/RegistrarEnvio";
import { textoEnvio } from "@/lib/orcamento/envio";
import { MarcarPiloto } from "@/components/orcamento/MarcarPiloto";
import { ReabrirEdicao } from "@/components/orcamento/ReabrirEdicao";
import { RenovarValidade } from "@/components/orcamento/RenovarValidade";
import { avisoValidade, STATUS_QUE_VENCEM } from "@/lib/orcamento/validade";
import { PreviaPdf } from "@/components/orcamento/PreviaPdf";
import { formatarDataBR, formatarDataHora, isoParaBR } from "@/lib/formatar";
import { nomeArquivoOrcamento } from "@/lib/orcamento/arquivos";
import { montarLinhaDoTempo } from "@/lib/orcamento/linha-do-tempo";
import { LinhaProximoContato } from "@/components/orcamento/LinhaProximoContato";
import { lerConfigFollowup } from "@/lib/orcamento/config-followup";
import { rotuloMotivo } from "@/lib/orcamento/status";
import { descontoAvistaCentavos, moedaCentavos } from "@/lib/orcamento/totais";
import { obterUsuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { EsqueletoLista } from "@/components/ui/Esqueleto";

// A renovação gera PDF e planilha numa ação do servidor chamada desta página.
export const maxDuration = 300;

const VALIDADE_URL_SEGUNDOS = 3600;

interface VersaoPdf {
  versao: number;
  caminho: string;
  /** Versões antigas (antes do dia 8) não têm planilha. */
  xlsx_caminho?: string | null;
  gerado_em: string;
  valor_total: number;
  /** Versão gerada por "Renovar validade". */
  renovada?: boolean;
  validade?: string;
}

async function Detalhe({
  params,
  searchParams,
}: Pick<PageProps<"/orcamentos/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const { renovar } = await searchParams;
  const usuario = await obterUsuarioAtual();
  const supabase = await criarClienteServidor();

  const { data: orc } = await supabase
    .from("orcamentos")
    .select(
      "id, numero, status, vendedora_id, cliente_id, valor_total, valor_fechado, motivo_perda, validade, criado_em, montado_em, gerado_em, enviado_em, ultimo_envio_em, pdf_caminho, xlsx_caminho, pdf_versao, pdf_versoes, endereco, piloto, clientes(nome, whatsapp)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!orc) notFound();

  const minha = orc.vendedora_id === usuario.id;
  const cliente = Array.isArray(orc.clientes) ? orc.clientes[0] : orc.clientes;
  const versoes = ((orc.pdf_versoes ?? []) as VersaoPdf[]).sort((a, b) => b.versao - a.versao);
  const temPdf = Boolean(orc.pdf_caminho);

  // Antes da migration dos ajustes a consulta falha: a tela segue sem o histórico.
  const { data: ajustes } = await supabase
    .from("orcamento_ajustes")
    .select("id, valor_anterior, valor_novo, motivo, observacao, criado_em, usuarios(nome)")
    .eq("orcamento_id", id)
    .order("id");

  const [{ data: eventos }, { data: cfg }, configFollowup] = await Promise.all([
    supabase
      .from("eventos")
      .select("de_status, para_status, criado_em")
      .eq("orcamento_id", id)
      .order("criado_em"),
    supabase
      .from("configuracoes_loja")
      .select("nome_fantasia, desconto_avista_pct")
      .eq("id", true)
      .maybeSingle(),
    lerConfigFollowup(supabase),
  ]);

  const nomePdf = nomeArquivoOrcamento(cliente?.nome, orc.gerado_em, orc.numero, "pdf");
  const nomeXlsx = `estoque-${nomeArquivoOrcamento(cliente?.nome, orc.gerado_em, orc.numero, "xlsx")}`;
  let urlPdf: string | null = null;
  let urlDownload: string | null = null;
  let urlXlsx: string | null = null;
  if (temPdf) {
    const [ver, baixar, planilha] = await Promise.all([
      supabase.storage.from("pdfs").createSignedUrl(orc.pdf_caminho, VALIDADE_URL_SEGUNDOS),
      supabase.storage
        .from("pdfs")
        .createSignedUrl(orc.pdf_caminho, VALIDADE_URL_SEGUNDOS, { download: nomePdf }),
      orc.xlsx_caminho
        ? supabase.storage
            .from("pdfs")
            .createSignedUrl(orc.xlsx_caminho, VALIDADE_URL_SEGUNDOS, { download: nomeXlsx })
        : Promise.resolve({ data: null }),
    ]);
    urlPdf = ver.data?.signedUrl ?? null;
    urlDownload = baixar.data?.signedUrl ?? null;
    urlXlsx = planilha.data?.signedUrl ?? null;
  }

  // Versões anteriores: links de download dos dois formatos (as de antes do dia 8 só têm PDF).
  const anteriores = await Promise.all(
    versoes
      .filter((v) => v.versao !== orc.pdf_versao)
      .map(async (v) => {
        const [pdf, xlsx] = await Promise.all([
          supabase.storage.from("pdfs").createSignedUrl(v.caminho, VALIDADE_URL_SEGUNDOS, {
            download: nomeArquivoOrcamento(cliente?.nome, v.gerado_em, orc.numero, "pdf", v.versao),
          }),
          v.xlsx_caminho
            ? supabase.storage.from("pdfs").createSignedUrl(v.xlsx_caminho, VALIDADE_URL_SEGUNDOS, {
                download: `estoque-${nomeArquivoOrcamento(
                  cliente?.nome,
                  v.gerado_em,
                  orc.numero,
                  "xlsx",
                  v.versao,
                )}`,
              })
            : Promise.resolve({ data: null }),
        ]);
        return { ...v, url: pdf.data?.signedUrl ?? null, urlXlsx: xlsx.data?.signedUrl ?? null };
      }),
  );

  const totalCentavos = Math.round(Number(orc.valor_total) * 100);
  const aVistaCentavos =
    totalCentavos - descontoAvistaCentavos(totalCentavos, Number(cfg?.desconto_avista_pct ?? 10));
  const linhaDoTempo = montarLinhaDoTempo({
    criadoEm: orc.criado_em,
    montadoEm: orc.montado_em,
    versoesPdf: versoes.map((v) => ({
      versao: v.versao,
      gerado_em: v.gerado_em,
      renovada: v.renovada,
      validade: v.validade,
    })),
    eventos: eventos ?? [],
  });

  const primeiroNome = (cliente?.nome ?? "").split(" ")[0] || "tudo bem";
  const mensagem =
    `Olá, ${primeiroNome}! Segue o orçamento nº ${orc.numero} da ${cfg?.nome_fantasia ?? "Luz Design"}.` +
    (orc.validade ? ` Válido até ${isoParaBR(orc.validade)}.` : "") +
    ` Qualquer dúvida, é só me chamar!`;
  const zap = cliente?.whatsapp ? cliente.whatsapp.replace(/\D/g, "") : null;
  const podeAcompanhar = (minha || ehGerencia(usuario.perfil)) && orc.status !== "rascunho";
  const editavel = minha && (orc.status === "rascunho" || orc.status === "gerado");
  // Vencido não é um status: é a validade passada (regra única em lib/orcamento/validade.ts).
  const aviso = avisoValidade(orc.status, orc.validade);
  const podeRenovar =
    (minha || ehGerencia(usuario.perfil)) &&
    temPdf &&
    (STATUS_QUE_VENCEM as readonly string[]).includes(orc.status);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Orçamento {orc.numero}</h1>
        <p className="text-lg text-zinc-600">
          {cliente?.nome ? (
            <Link href={`/clientes/${orc.cliente_id}`} className="underline">
              {cliente.nome}
            </Link>
          ) : (
            "Sem cliente"
          )}
        </p>
        {orc.endereco ? <p className="text-lg text-zinc-600">Obra: {orc.endereco}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <BadgeStatus status={orc.status} />
          {aviso ? (
            <span
              className={`rounded-full px-3 py-1 text-base font-medium ${
                aviso.tipo === "vencido"
                  ? "bg-rose-100 text-rose-900"
                  : "bg-amber-100 text-amber-900"
              }`}
            >
              {aviso.texto}
            </span>
          ) : null}
        </div>
        <LinhaProximoContato
          status={orc.status}
          ultimoEnvioEm={orc.ultimo_envio_em}
          config={configFollowup}
        />
        {aviso?.tipo === "vencido" && orc.validade ? (
          <p
            role="alert"
            className="rounded-lg border-2 border-rose-700 bg-rose-50 p-3 text-lg text-rose-950"
          >
            Os preços e a validade expiraram em {isoParaBR(orc.validade).slice(0, 5)}. Renove para
            mandar de novo.
          </p>
        ) : null}
      </div>

      {ehGerencia(usuario.perfil) ? (
        <MarcarPiloto orcamentoId={id} piloto={Boolean(orc.piloto)} />
      ) : null}

      {podeRenovar ? (
        <RenovarValidade
          orcamentoId={id}
          abrirInicial={renovar === "1"}
          podeEditar={minha}
          vencido={aviso?.tipo === "vencido"}
        />
      ) : null}

      {orc.status === "rascunho" && minha ? (
        <div className="space-y-3">
          <p className="text-lg text-zinc-600">Este orçamento ainda é um rascunho.</p>
          <Link
            href={`/orcamentos/${id}/editar`}
            className="bg-primario text-sobre-primario flex min-h-14 items-center justify-center rounded-lg text-lg font-semibold"
          >
            Continuar
          </Link>
          <Link
            href={`/orcamentos/${id}/revisao`}
            className="flex min-h-14 items-center justify-center rounded-lg border border-zinc-300 text-lg"
          >
            Selecionar produtos
          </Link>
        </div>
      ) : null}

      {podeAcompanhar ? (
        <section aria-label="Acompanhamento" className="space-y-3">
          <h2 className="text-xl font-semibold">Acompanhamento</h2>
          {orc.status === "fechado" && orc.valor_fechado ? (
            <ValorVendido
              orcamentoId={id}
              orcado={Number(orc.valor_total)}
              vendido={Number(orc.valor_fechado)}
              ajustes={(ajustes ?? []) as unknown as AjusteView[]}
            />
          ) : null}
          {orc.status === "perdido" && orc.motivo_perda ? (
            <p className="text-lg text-red-800">
              Motivo da perda: {rotuloMotivo(orc.motivo_perda)}.
            </p>
          ) : null}
          <StatusAcoes
            orcamentoId={id}
            status={orc.status as StatusOrcamento}
            valorTotal={Number(orc.valor_total)}
            geradoEm={orc.gerado_em}
            enviadoEm={orc.enviado_em}
          />
          {textoEnvio({ enviadoEm: orc.enviado_em, ultimoEnvioEm: orc.ultimo_envio_em }) ? (
            <p className="text-base text-zinc-600">
              {textoEnvio({ enviadoEm: orc.enviado_em, ultimoEnvioEm: orc.ultimo_envio_em })}.
            </p>
          ) : null}
          {minha && ["enviado", "followup_d5", "followup_d10"].includes(orc.status) ? (
            <ReabrirEdicao orcamentoId={id} />
          ) : null}
          {minha &&
          ["enviado", "followup_d5", "followup_d10", "fechado", "perdido"].includes(orc.status) ? (
            <Link
              href={`/orcamentos/${id}/revisao`}
              className="flex min-h-12 items-center justify-center rounded-lg border border-zinc-300 text-lg"
            >
              Ver produtos (só leitura)
            </Link>
          ) : null}
        </section>
      ) : null}

      {totalCentavos > 0 ? (
        <section aria-label="Valores" className="space-y-1 rounded-lg border-2 border-zinc-300 p-4">
          <p className="flex items-baseline justify-between text-lg">
            <span>Total</span>
            <span className="text-2xl font-semibold">{moedaCentavos(totalCentavos)}</span>
          </p>
          <p className="flex items-baseline justify-between text-lg text-zinc-700">
            <span>
              À vista ({String(Number(cfg?.desconto_avista_pct ?? 10)).replace(".", ",")}%)
            </span>
            <span className="font-semibold">{moedaCentavos(aVistaCentavos)}</span>
          </p>
          {orc.validade ? (
            <p className="pt-1 text-base text-zinc-600">Válido até {isoParaBR(orc.validade)}</p>
          ) : null}
        </section>
      ) : null}

      {temPdf && urlPdf && urlDownload ? (
        <EnvioAposAcao
          orcamentoId={id}
          geradoEm={orc.gerado_em}
          ativo={
            orc.status === "gerado" && !orc.enviado_em && (minha || ehGerencia(usuario.perfil))
          }
        >
          <section aria-label="PDF" className="space-y-3">
            <h2 className="text-xl font-semibold">Orçamento (versão {orc.pdf_versao})</h2>
            {/* Tela grande: prévia do PDF na página (montada só no cliente). Celular: o botão abre o leitor do aparelho. */}
            <PreviaPdf url={urlPdf} titulo={`Prévia do orçamento ${orc.numero}`} />
            <a
              href={urlPdf}
              target="_blank"
              rel="noopener"
              className="flex min-h-14 items-center justify-center rounded-lg border border-amber-700 text-lg font-semibold text-amber-700 md:hidden"
            >
              Ver PDF
            </a>
            {minha ? (
              <CompartilharPdf
                urlPdf={urlPdf}
                urlDownload={urlDownload}
                nomeArquivo={nomePdf}
                whatsappCliente={zap}
                mensagem={mensagem}
              />
            ) : (
              <a
                href={urlDownload}
                download={nomePdf}
                className="flex min-h-14 items-center justify-center rounded-lg border border-zinc-300 text-lg"
              >
                Baixar PDF
              </a>
            )}
            {urlXlsx ? (
              <div className="space-y-1">
                <a
                  href={urlXlsx}
                  download={nomeXlsx}
                  className="flex min-h-14 items-center justify-center rounded-lg border border-zinc-300 text-lg"
                >
                  Baixar planilha do estoque (XLSX)
                </a>
                <p className="text-base text-zinc-600">
                  Para o estoque: tem fabricante e referência. Não envie ao cliente. Se editar a
                  planilha, lembre de informar o valor final ao marcar Fechado.
                </p>
              </div>
            ) : null}
            {editavel ? (
              <Link
                href={`/orcamentos/${id}/revisao`}
                className="flex min-h-14 items-center justify-center rounded-lg border border-zinc-300 text-lg"
              >
                Editar (gera nova versão)
              </Link>
            ) : null}
          </section>
        </EnvioAposAcao>
      ) : null}

      {anteriores.length > 0 ? (
        <section aria-label="Versões anteriores" className="space-y-2">
          <h2 className="text-xl font-semibold">Versões anteriores</h2>
          <ul className="space-y-1">
            {anteriores.map((v) => (
              <li key={v.versao} className="text-lg">
                {v.url ? (
                  <a href={v.url} download className="min-h-11 text-amber-700 underline">
                    Versão {v.versao} (PDF)
                  </a>
                ) : (
                  <span>Versão {v.versao}</span>
                )}
                {v.urlXlsx ? (
                  <>
                    {" · "}
                    <a href={v.urlXlsx} download className="min-h-11 text-amber-700 underline">
                      planilha do estoque
                    </a>
                  </>
                ) : null}
                <span className="text-zinc-600">
                  {" "}
                  · {formatarDataBR(v.gerado_em)} ·{" "}
                  {moedaCentavos(Math.round(Number(v.valor_total) * 100))}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Linha do tempo" className="space-y-2">
        <h2 className="text-xl font-semibold">Linha do tempo</h2>
        <ol className="space-y-2 border-l-2 border-zinc-200 pl-4">
          {linhaDoTempo.map((e, i) => (
            <li key={i}>
              <p className="text-lg">{e.texto}</p>
              <p className="text-base text-zinc-600">{formatarDataHora(e.quando)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default function Page({ params, searchParams }: PageProps<"/orcamentos/[id]">) {
  return (
    <Suspense fallback={<EsqueletoLista />}>
      <Detalhe params={params} searchParams={searchParams} />
    </Suspense>
  );
}
