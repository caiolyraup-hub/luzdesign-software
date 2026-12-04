import { Suspense } from "react";
import { Editor } from "@/components/orcamento/Editor";
import { FormularioRapido } from "@/components/orcamento/FormularioRapido";
import { EsqueletoLista } from "@/components/ui/Esqueleto";

async function Escolher({ searchParams }: Pick<PageProps<"/orcamentos/novo">, "searchParams">) {
  // ?completo=1: o formulário antigo, uma pergunta por tela.
  if ((await searchParams).completo)
    return (
      <Editor orcamentoId={null} respostasIniciais={{}} anexosIniciais={[]} passoInicial={1} />
    );
  return <FormularioRapido />;
}

export default function Page({ searchParams }: PageProps<"/orcamentos/novo">) {
  return (
    <Suspense fallback={<EsqueletoLista />}>
      <Escolher searchParams={searchParams} />
    </Suspense>
  );
}
