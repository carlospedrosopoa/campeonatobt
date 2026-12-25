import { NextRequest, NextResponse } from "next/server";
import { requireGlobalAdmin } from "@/lib/torneio-admin-auth";
import {
  ErroLiga,
  adicionarEtapa,
  atualizarEtapa,
  atualizarLiga,
  criarTemporada,
  detalharLiga,
  excluirLiga,
  excluirTemporada,
  definirDataEtapa,
  gerarEtapa,
  opcoesRanking,
  publicarLiga,
  registrarRepasse,
  removerEtapa,
  renomearTemporada,
  torneiosDisponiveis,
} from "@/services/ligas.service";
import { arenasDoPlay } from "@/services/arenas-play.service";

type Ctx = { params: Promise<{ id: string }> };

function erro(e: unknown) {
  if (e instanceof ErroLiga) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("Erro na liga:", e);
  return NextResponse.json({ error: "Erro interno do servidor" }, { status: 500 });
}

export async function GET(_request: NextRequest, { params }: Ctx) {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  try {
    const { id } = await params;
    const [dados, rankings] = await Promise.all([detalharLiga(id), opcoesRanking()]);
    return NextResponse.json({ ...dados, rankings }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return erro(e);
  }
}

/** Body: { nome, descricao?, logoUrl?, rankingId?, repasse?: { arena, operacao, plataforma } } */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  try {
    const { id } = await params;
    await atualizarLiga(id, (await request.json().catch(() => null)) ?? {});
    return NextResponse.json({ ok: true });
  } catch (e) {
    return erro(e);
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  try {
    const { id } = await params;
    await excluirLiga(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return erro(e);
  }
}

/**
 * Body: { acao, ... }
 *   publicar (publicada): abre ou fecha a pagina publica da liga
 *   torneios: torneios que ainda nao sao etapa
 *   criarTemporada (nome) | renomearTemporada (temporadaId, nome) | excluirTemporada (temporadaId)
 *   adicionarEtapa (temporadaId, torneioId, nivel?) | editarEtapa (etapaId, nivel?, temporadaId?) | removerEtapa (etapaId)
 *   arenas: arenas do Play na Quadra para escolher a sede
 *   gerarEtapa (temporadaId, itens: [{ modeloId, arenaId, data }]): copia o ultimo torneio de cada nivel; data AAAA-MM = so o mes previsto
 *   definirData (etapaId, data): etapa que estava so com o mes previsto
 *   repasse (etapaId, feitoEm: AAAA-MM-DD ou vazio para desfazer, valor: total repassado, obs?)
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const acesso = await requireGlobalAdmin();
  if ("response" in acesso) return acesso.response;
  try {
    const { id } = await params;
    const b = (await request.json().catch(() => null)) ?? {};
    const temporadaId = String(b.temporadaId ?? "");
    const etapaId = String(b.etapaId ?? "");
    if (b.acao === "torneios") return NextResponse.json({ torneios: await torneiosDisponiveis() });
    if (b.acao === "arenas") return NextResponse.json({ arenas: await arenasDoPlay() });
    if (b.acao === "gerarEtapa") return NextResponse.json(await gerarEtapa(id, temporadaId, b.itens));
    if (b.acao === "criarTemporada") return NextResponse.json(await criarTemporada(id, b.nome));
    if (b.acao === "adicionarEtapa") return NextResponse.json(await adicionarEtapa(id, temporadaId, b.torneioId, b.nivel));
    if (b.acao === "publicar") await publicarLiga(id, b.publicada === true);
    else if (b.acao === "renomearTemporada") await renomearTemporada(id, temporadaId, b.nome);
    else if (b.acao === "excluirTemporada") await excluirTemporada(id, temporadaId);
    else if (b.acao === "editarEtapa") await atualizarEtapa(id, etapaId, { nivel: b.nivel, temporadaId: b.temporadaId });
    else if (b.acao === "definirData") await definirDataEtapa(id, etapaId, b.data);
    else if (b.acao === "removerEtapa") await removerEtapa(id, etapaId);
    else if (b.acao === "repasse") await registrarRepasse(id, etapaId, b.feitoEm, b.valor, b.obs);
    else return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return erro(e);
  }
}
