// Busca de produtos da tela de seleção. É uma rota (e não uma Server Action) porque o Next envia uma
// ação por vez: como ação, a busca ficava parada esperando o item anterior terminar de salvar.
import { NextResponse, type NextRequest } from "next/server";
import { buscarParaRevisao } from "@/lib/orcamento/busca-revisao";
import { obterUsuarioAtual } from "@/lib/sessao";
import { criarClienteServidor } from "@/lib/supabase/servidor";

export async function GET(request: NextRequest) {
  await obterUsuarioAtual();
  const q = request.nextUrl.searchParams;
  const supabase = await criarClienteServidor();
  try {
    const produtos = await buscarParaRevisao(supabase, q.get("texto") ?? "", q.get("categoria"));
    return NextResponse.json({ ok: true, produtos }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { ok: false, erro: "Não foi possível buscar agora." },
      { status: 502 },
    );
  }
}
