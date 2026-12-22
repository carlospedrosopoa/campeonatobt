import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-request";
import { PLACAR_EXIGE_CONFIRMACAO, bloqueioRecursoCapitaes, equipeDoAtletaNaPartida } from "@/lib/capitaes-jogos";
import { ErroPlacar, placarSubmissoesService } from "@/services/placar-submissoes.service";
import { db } from "@/db";
import { categorias, equipeIntegrantes, partidas, placarSubmissoes, torneios, usuarios } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { categoriaConfigService } from "@/services/categoria-config.service";
import { calcularResultadoPartida, obterRegrasPartidaEfetivas } from "@/lib/regras-partida";
import { gerarTokenAleatorio, sha256Hex } from "@/lib/token";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ partidaId: string }> }
) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.user.perfil !== "ATLETA") return NextResponse.json({ error: "Não autorizado" }, { status: 403 });

  const { partidaId } = await params;
  const body = (await request.json().catch(() => null)) as any;
  const detalhesPlacar = Array.isArray(body?.detalhesPlacar) ? body.detalhesPlacar : null;
  if (!detalhesPlacar) return NextResponse.json({ error: "detalhesPlacar é obrigatório" }, { status: 400 });

  const partidaRows = await db
    .select({
      id: partidas.id,
      torneioId: partidas.torneioId,
      categoriaId: partidas.categoriaId,
      fase: partidas.fase,
      equipeAId: partidas.equipeAId,
      equipeBId: partidas.equipeBId,
      status: partidas.status,
      dataHorario: partidas.dataHorario,
      quadra: partidas.quadra,
      torneioNome: torneios.nome,
      torneioSlug: torneios.slug,
      superCampeonato: torneios.superCampeonato,
      superCampeonatoFormato: torneios.superCampeonatoFormato,
      categoriaNome: categorias.nome,
    })
    .from(partidas)
    .innerJoin(torneios, eq(partidas.torneioId, torneios.id))
    .innerJoin(categorias, eq(partidas.categoriaId, categorias.id))
    .where(eq(partidas.id, partidaId))
    .limit(1);

  const partida = partidaRows[0];
  if (!partida) return NextResponse.json({ error: "Partida não encontrada" }, { status: 404 });
  const bloqueio = await bloqueioRecursoCapitaes(partidaId, "PLACAR");
  if (bloqueio) return bloqueio;

  const membro = await db
    .select({ id: equipeIntegrantes.id })
    .from(equipeIntegrantes)
    .where(and(eq(equipeIntegrantes.usuarioId, auth.user.id), inArray(equipeIntegrantes.equipeId, [partida.equipeAId, partida.equipeBId])))
    .limit(1);
  if (!membro[0]) return NextResponse.json({ error: "Você não faz parte desta partida" }, { status: 403 });
  if (partida.status === "CANCELADA") return NextResponse.json({ error: "Este jogo foi anulado pela organização" }, { status: 409 });
  if (partida.status === "FINALIZADA" || partida.status === "WO") {
    return NextResponse.json({ error: "Este jogo já tem resultado oficial" }, { status: 409 });
  }

  // qualquer atleta do jogo informa; a confirmacao fica com a dupla adversaria
  const minhaEquipeId = await equipeDoAtletaNaPartida(auth.user.id, [partida.equipeAId, partida.equipeBId]);

  const [pendenteAtual] = await db
    .select({
      id: placarSubmissoes.id,
      usuarioId: placarSubmissoes.usuarioId,
    })
    .from(placarSubmissoes)
    .where(and(eq(placarSubmissoes.partidaId, partidaId), eq(placarSubmissoes.status, "PENDENTE")))
    .limit(1);
  const equipeDoInformante = pendenteAtual ? await equipeDoAtletaNaPartida(pendenteAtual.usuarioId, [partida.equipeAId, partida.equipeBId]) : null;
  const pendenteDaMinhaDupla = Boolean(pendenteAtual && equipeDoInformante === minhaEquipeId);

  if (detalhesPlacar.length === 0) {
    if (pendenteAtual?.id && pendenteDaMinhaDupla) {
      await db
        .update(placarSubmissoes)
        .set({
          status: "CANCELADA",
          canceladoEm: new Date(),
          canceladoMotivo: "Zerado pela dupla que informou",
          atualizadoEm: new Date(),
        })
        .where(eq(placarSubmissoes.id, pendenteAtual.id));
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  }

  if (PLACAR_EXIGE_CONFIRMACAO && pendenteAtual?.id && !pendenteDaMinhaDupla) {
    return NextResponse.json({ error: "A dupla adversária já informou o placar. Confirme ou recuse." }, { status: 409 });
  }

  const config = await categoriaConfigService.obterOuDefault(partida.categoriaId);
  const regras = obterRegrasPartidaEfetivas({
    regrasBase: config.regrasPartida,
    regrasPorFase: config.regrasPartidaPorFase ?? null,
    fase: partida.fase,
    superCampeonato: partida.superCampeonato,
    superCampeonatoFormato: partida.superCampeonatoFormato,
  });

  let resultado: ReturnType<typeof calcularResultadoPartida>;
  try {
    resultado = calcularResultadoPartida({
      regras,
      equipeAId: partida.equipeAId,
      equipeBId: partida.equipeBId,
      detalhesPlacar,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Placar inválido" }, { status: 400 });
  }

  const tokenHash = sha256Hex(gerarTokenAleatorio(32));
  const expira = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const upsert = pendenteAtual?.id
    ? await db
        .update(placarSubmissoes)
        .set({
          usuarioId: auth.user.id,
          status: "PENDENTE",
          detalhesPlacar: resultado.detalhesPlacar as any,
          placarA: resultado.placarA,
          placarB: resultado.placarB,
          vencedorId: resultado.vencedorId,
          tokenHash,
          tokenExpiraEm: expira,
          confirmadoEm: null,
          confirmadoPorUsuarioId: null,
          canceladoEm: null,
          canceladoMotivo: null,
          atualizadoEm: new Date(),
        })
        .where(eq(placarSubmissoes.id, pendenteAtual.id))
        .returning()
    : await db
        .insert(placarSubmissoes)
        .values({
          partidaId: partida.id,
          usuarioId: auth.user.id,
          status: "PENDENTE",
          detalhesPlacar: resultado.detalhesPlacar as any,
          placarA: resultado.placarA,
          placarB: resultado.placarB,
          vencedorId: resultado.vencedorId,
          tokenHash,
          tokenExpiraEm: expira,
          atualizadoEm: new Date(),
        })
        .returning();
  const submissao = upsert[0];

  // sem confirmacao da dupla adversaria: o placar de quem informou ja vira o resultado oficial
  if (!PLACAR_EXIGE_CONFIRMACAO) {
    try {
      const updated = await placarSubmissoesService.confirmarPendente({ partidaId: partida.id, confirmadoPorUsuarioId: auth.user.id });
      return NextResponse.json(
        { ok: true, submissaoId: submissao.id, status: "CONFIRMADA", partida: updated },
        { headers: { "Cache-Control": "no-store" } }
      );
    } catch (e) {
      // sem confirmacao nao existe "aguardando o adversario": se nao gravou, descarta a submissao
      await db
        .update(placarSubmissoes)
        .set({ status: "CANCELADA", canceladoEm: new Date(), canceladoMotivo: "Falha ao gravar o resultado", atualizadoEm: new Date() })
        .where(and(eq(placarSubmissoes.id, submissao.id), eq(placarSubmissoes.status, "PENDENTE")))
        .catch(() => null);
      if (e instanceof ErroPlacar) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error("Erro ao gravar placar do atleta:", e);
      return NextResponse.json({ error: "Não foi possível gravar o placar. Tente de novo." }, { status: 500 });
    }
  }

  return NextResponse.json(
    { ok: true, submissaoId: submissao.id, status: "PENDENTE" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
