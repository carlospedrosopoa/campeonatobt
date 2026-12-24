import { NextRequest, NextResponse, after } from "next/server";
import { requireUser } from "@/lib/auth-request";
import { db } from "@/db";
import { categorias, equipeIntegrantes, equipes, inscricaoPagamentos, inscricoes, partidas, torneioAtletaPrefs, torneios, usuarios } from "@/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { inscricoesService, resolverGeneroAtleta } from "@/services/inscricoes.service";
import { torneioResultadosService } from "@/services/torneio-resultados.service";
import { playGetUsuarioLogado } from "@/services/playnaquadra-client";
import { extractPlayIdentity } from "@/services/playnaquadra-session.service";
import { categoriaConfigService, tipoParticipacaoEhDupla, tipoParticipacaoEhIndividual } from "@/services/categoria-config.service";
import { ErroSmart, validarInscricaoSmart } from "@/services/smart-torneio.service";
import { posicoesNaFila } from "@/services/vagas.service";
import { avisarNovaInscricao } from "@/services/vagas-rotina.service";

export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;

  const idsRows = await db
    .select({ inscricaoId: inscricoes.id })
    .from(inscricoes)
    .innerJoin(equipes, eq(inscricoes.equipeId, equipes.id))
    .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, equipes.id))
    .where(eq(equipeIntegrantes.usuarioId, auth.user.id))
    .orderBy(desc(inscricoes.dataInscricao));

  const ids = idsRows.map((r) => r.inscricaoId);
  if (ids.length === 0) {
    return NextResponse.json([], { headers: { "Cache-Control": "no-store", Vary: "Authorization" } });
  }

  const rows = await db
    .select({
      inscricaoId: inscricoes.id,
      status: inscricoes.status,
      dataInscricao: inscricoes.dataInscricao,
      vagaPrazo: inscricoes.vagaPrazo,
      vagaPerdidaEm: inscricoes.vagaPerdidaEm,
      torneioVagaPrazoHoras: torneios.vagaPrazoHoras,
      torneioId: torneios.id,
      torneioNome: torneios.nome,
      torneioSlug: torneios.slug,
      torneioPixChave: torneios.pixChave,
      torneioPixNome: torneios.pixNome,
      torneioPixCidade: torneios.pixCidade,
      torneioCobrancaPor: torneios.cobrancaPor,
      torneioCamisetaOpcoes: torneios.camisetaOpcoes,
      minhaCamisetaOpcao: torneioAtletaPrefs.camisetaOpcao,
      categoriaId: categorias.id,
      categoriaNome: categorias.nome,
      categoriaSlug: categorias.slug,
      categoriaValorInscricao: categorias.valorInscricao,
      equipeId: equipes.id,
      equipeNome: equipes.nome,
      atletaId: usuarios.id,
      atletaNome: usuarios.nome,
      atletaEmail: usuarios.email,
      atletaTelefone: usuarios.telefone,
      atletaFotoUrl: usuarios.fotoUrl,
      meuPago: inscricaoPagamentos.pago,
      meuPagamentoStatus: inscricaoPagamentos.status,
      meuValorDevido: inscricaoPagamentos.valorDevido,
    })
    .from(inscricoes)
    .innerJoin(equipes, eq(inscricoes.equipeId, equipes.id))
    .innerJoin(equipeIntegrantes, eq(equipeIntegrantes.equipeId, equipes.id))
    .innerJoin(usuarios, eq(equipeIntegrantes.usuarioId, usuarios.id))
    .innerJoin(torneios, eq(inscricoes.torneioId, torneios.id))
    .innerJoin(categorias, eq(inscricoes.categoriaId, categorias.id))
    .leftJoin(
      torneioAtletaPrefs,
      and(eq(torneioAtletaPrefs.torneioId, torneios.id), eq(torneioAtletaPrefs.usuarioId, auth.user.id))
    )
    .leftJoin(
      inscricaoPagamentos,
      and(eq(inscricaoPagamentos.inscricaoId, inscricoes.id), eq(inscricaoPagamentos.usuarioId, auth.user.id))
    )
    .where(inArray(inscricoes.id, ids))
    .orderBy(desc(inscricoes.dataInscricao));

  const map = new Map<
    string,
    {
      id: string;
      status: string;
      dataInscricao: Date;
      vagaPrazo: Date | null;
      vagaPerdida: boolean;
      vagaPrazoHoras: number | null;
      posicaoFila: number | null;
      torneio: { id: string; nome: string; slug: string; temJogosEmAndamento: boolean };
      torneioCamisetaOpcoes: string[] | null;
      minhaCamisetaOpcao: string | null;
      categoria: { id: string; nome: string; slug: string; valorInscricao: string | null };
      categoriaConcluida: boolean;
      categoriaComInscricoesEncerradas: boolean;
      torneioPix: { chave: string | null; nome: string | null; cidade: string | null };
      cobrancaPor: "ARENA" | "PLAY";
      meuPagamento: { pago: boolean; status: string; valorDevido: string | null };
      medalha: "OURO" | "PRATA" | null;
      equipe: { id: string; nome: string | null; atletas: { id: string; nome: string; email: string; telefone: string | null; fotoUrl: string | null }[] };
    }
  >();

  for (const r of rows) {
    const key = r.inscricaoId;
    const current = map.get(key);
    if (!current) {
      map.set(key, {
        id: r.inscricaoId,
        status: r.status,
        dataInscricao: r.dataInscricao,
        vagaPrazo: r.vagaPrazo,
        vagaPerdida: Boolean(r.vagaPerdidaEm),
        vagaPrazoHoras: r.torneioVagaPrazoHoras,
        posicaoFila: null,
        torneio: { id: r.torneioId, nome: r.torneioNome, slug: r.torneioSlug, temJogosEmAndamento: false },
        torneioCamisetaOpcoes: (r.torneioCamisetaOpcoes as string[] | null) ?? null,
        minhaCamisetaOpcao: r.minhaCamisetaOpcao ?? null,
        categoria: { id: r.categoriaId, nome: r.categoriaNome, slug: r.categoriaSlug, valorInscricao: r.categoriaValorInscricao ?? null },
        categoriaConcluida: false,
        categoriaComInscricoesEncerradas: false,
        // cobranca online: a chave Pix fixa do torneio nao vale
        torneioPix:
          r.torneioCobrancaPor === "PLAY"
            ? { chave: null, nome: null, cidade: null }
            : { chave: r.torneioPixChave ?? null, nome: r.torneioPixNome ?? null, cidade: r.torneioPixCidade ?? null },
        cobrancaPor: r.torneioCobrancaPor,
        meuPagamento: {
          pago: Boolean(r.meuPago) || r.meuPagamentoStatus === "PAGO",
          status: r.meuPagamentoStatus ?? (Boolean(r.meuPago) ? "PAGO" : "PENDENTE"),
          valorDevido: r.meuValorDevido ?? null,
        },
        medalha: null,
        equipe: {
          id: r.equipeId,
          nome: r.equipeNome,
          atletas: [{ id: r.atletaId, nome: r.atletaNome, email: r.atletaEmail, telefone: r.atletaTelefone ?? null, fotoUrl: r.atletaFotoUrl ?? null }],
        },
      });
    } else {
      current.equipe.atletas.push({ id: r.atletaId, nome: r.atletaNome, email: r.atletaEmail, telefone: r.atletaTelefone ?? null, fotoUrl: r.atletaFotoUrl ?? null });
    }
  }

  const result = Array.from(map.values());
  const naFila = result.filter((i) => i.status === "FILA_ESPERA" && i.vagaPrazoHoras);
  if (naFila.length > 0) {
    const posicoes = await posicoesNaFila(naFila.map((i) => i.categoria.id));
    for (const i of naFila) i.posicaoFila = posicoes.get(i.id) ?? null;
  }
  const torneioIds = Array.from(new Set(result.map((i) => i.torneio.id).filter(Boolean)));
  const categoriaIds = Array.from(new Set(result.map((i) => i.categoria.id).filter(Boolean)));
  const podiosPorTorneio = await torneioResultadosService.listarPodiosPorTorneioIds(torneioIds);
  if (torneioIds.length > 0) {
    const torneiosComJogos = await db
      .select({ torneioId: partidas.torneioId })
      .from(partidas)
      .where(and(inArray(partidas.torneioId, torneioIds), inArray(partidas.status, ["EM_ANDAMENTO", "FINALIZADA", "WO"] as any)))
      .groupBy(partidas.torneioId);
    const started = new Set(torneiosComJogos.map((t) => t.torneioId));
    for (const item of result) {
      item.torneio.temJogosEmAndamento = started.has(item.torneio.id);
    }
  }
  const categoriasComPartidas =
    categoriaIds.length > 0
      ? new Set(
          (await db
            .select({ categoriaId: partidas.categoriaId })
            .from(partidas)
            .where(inArray(partidas.categoriaId, categoriaIds))
            .groupBy(partidas.categoriaId)
          ).map((r) => r.categoriaId),
        )
      : new Set<string>();
  for (const item of result) {
    const podios = podiosPorTorneio.get(item.torneio.id) ?? [];
    const podioCategoria = podios.find((p) => p.categoriaId === item.categoria.id);
    item.categoriaConcluida = Boolean(podioCategoria?.campeaoEquipeId);
    item.categoriaComInscricoesEncerradas = categoriasComPartidas.has(item.categoria.id);
    item.medalha = !podioCategoria
      ? null
      : item.equipe.id === podioCategoria.campeaoEquipeId
        ? "OURO"
        : item.equipe.id === podioCategoria.viceEquipeId
          ? "PRATA"
          : null;
    const nomeAtual = (item.equipe.nome || "").trim();
    if (!nomeAtual) {
      const nomes = item.equipe.atletas
        .map((a) => (a.nome || "").trim().split(/\s+/)[0])
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b));
      item.equipe.nome = nomes.length > 0 ? nomes.join("/") : "Equipe";
    }
  }

  return NextResponse.json(result, { headers: { "Cache-Control": "no-store", Vary: "Authorization" } });
}

export async function POST(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;

  const body = (await request.json().catch(() => null)) as any;
  const categoriaId = (body?.categoriaId as string | undefined)?.trim();
  const equipeNome = (body?.equipeNome as string | undefined)?.trim();
  const camisetaOpcaoRaw = typeof body?.camisetaOpcao === "string" ? body.camisetaOpcao.trim() : "";
  const parceiro = body?.parceiro as any;
  const atletaLogadoNomeBody = (body?.atletaLogadoNome as string | undefined)?.trim() || null;
  const atletaLogadoEmailBody = (body?.atletaLogadoEmail as string | undefined)?.trim().toLowerCase() || null;
  const atletaLogadoTelefoneBody = (body?.atletaLogadoTelefone as string | undefined)?.trim() || null;
  const generoAtletaLogadoBodyRaw = typeof body?.generoAtletaLogado === "string" ? body.generoAtletaLogado.trim() : null;

  const parceiroNome = (parceiro?.nome as string | undefined)?.trim();
  const parceiroEmail = (parceiro?.email as string | undefined)?.trim().toLowerCase();
  const parceiroTelefone = (parceiro?.telefone as string | undefined)?.trim();
  const parceiroGenero = (typeof parceiro?.genero === "string" ? parceiro.genero : "").trim() || null;
  const parceiroCamisetaOpcaoRaw = typeof parceiro?.camisetaOpcao === "string" ? parceiro.camisetaOpcao.trim() : "";
  const parceiroPlayAtletaId =
    (parceiro?.playnaquadraAtletaId as string | undefined | null)?.trim() ||
    (parceiro?.id as string | undefined | null)?.trim() ||
    null;

  if (!categoriaId) return NextResponse.json({ error: "categoriaId é obrigatório" }, { status: 400 });

  const cat = await db
    .select({
      id: categorias.id,
      torneioId: categorias.torneioId,
      nome: categorias.nome,
    })
    .from(categorias)
    .where(eq(categorias.id, categoriaId))
    .limit(1);
  const categoria = cat[0];
  if (!categoria) return NextResponse.json({ error: "Categoria não encontrada" }, { status: 404 });
  const categoriaConfig = await categoriaConfigService.obterOuDefault(categoriaId);
  const tipoParticipacao =
    categoriaConfig.tipoParticipacao === "SIMPLES"
      ? "SIMPLES"
      : categoriaConfig.tipoParticipacao === "DUPLAS_SORTEADAS"
        ? "DUPLAS_SORTEADAS"
        : "DUPLAS";
  const exigeDupla = tipoParticipacao === "DUPLAS";
  if (exigeDupla && (!parceiroNome || !parceiroEmail || !parceiroPlayAtletaId)) {
    return NextResponse.json({ error: "Selecione um parceiro com perfil no Play na Quadra" }, { status: 400 });
  }

  const t = await db
    .select({ id: torneios.id, status: torneios.status, camisetaOpcoes: torneios.camisetaOpcoes })
    .from(torneios)
    .where(eq(torneios.id, categoria.torneioId))
    .limit(1);
  const torneio = t[0];
  if (!torneio) return NextResponse.json({ error: "Torneio não encontrado" }, { status: 404 });
  if (torneio.status !== "ABERTO") return NextResponse.json({ error: "Inscrições não estão abertas para este torneio" }, { status: 400 });
  // Smart Torneio: exige o codigo e respeita o limite de atletas habilitados
  try {
    await validarInscricaoSmart({ torneioId: torneio.id, categoriaId, codigo: body?.codigoSmart ?? null });
  } catch (e) {
    if (e instanceof ErroSmart) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }

  const opcoes = Array.isArray(torneio.camisetaOpcoes) ? (torneio.camisetaOpcoes as any[]).map((s) => String(s)) : [];
  const normalize = (v: string) => (v || "").trim().replace(/\s+/g, " ");
  const mapLower = new Map(opcoes.map((o) => [normalize(o).toLowerCase(), o]));
  const match = camisetaOpcaoRaw ? mapLower.get(normalize(camisetaOpcaoRaw).toLowerCase()) ?? null : null;
  const parceiroMatch = parceiroCamisetaOpcaoRaw ? mapLower.get(normalize(parceiroCamisetaOpcaoRaw).toLowerCase()) ?? null : null;
  if (opcoes.length > 0 && camisetaOpcaoRaw && !match) {
    return NextResponse.json({ error: "Opção de camiseta inválida para este torneio" }, { status: 400 });
  }
  if (opcoes.length > 0 && parceiroCamisetaOpcaoRaw && !parceiroMatch) {
    return NextResponse.json({ error: "Opção de camiseta do parceiro inválida para este torneio" }, { status: 400 });
  }

  if (opcoes.length > 0 && !match) {
    const pref = await db
      .select({ id: torneioAtletaPrefs.id })
      .from(torneioAtletaPrefs)
      .where(and(eq(torneioAtletaPrefs.torneioId, torneio.id), eq(torneioAtletaPrefs.usuarioId, auth.user.id)))
      .limit(1);
    if (!pref[0]) {
      return NextResponse.json({ error: "Selecione o tamanho/modelo de camiseta para este torneio" }, { status: 400 });
    }
  }
  if (exigeDupla && opcoes.length > 0 && !parceiroMatch) {
    return NextResponse.json({ error: "Selecione o tamanho/modelo de camiseta do parceiro para este torneio" }, { status: 400 });
  }

  const partidasExistentes = await db.select({ id: partidas.id }).from(partidas).where(eq(partidas.categoriaId, categoriaId)).limit(1);
  if (partidasExistentes.length > 0) {
    return NextResponse.json({ error: "Inscrições encerradas: jogos já foram gerados nesta categoria" }, { status: 400 });
  }

  const atleta = await db
    .select({
      id: usuarios.id,
      nome: usuarios.nome,
      email: usuarios.email,
      telefone: usuarios.telefone,
      perfil: usuarios.perfil,
      playnaquadraAtletaId: usuarios.playnaquadraAtletaId,
    })
    .from(usuarios)
    .where(and(eq(usuarios.id, auth.user.id), eq(usuarios.perfil, "ATLETA")))
    .limit(1);
  const atletaUser = atleta[0];
  if (!atletaUser) return NextResponse.json({ error: "Usuário atleta não encontrado" }, { status: 404 });

  let atletaLogado: {
    nome: string;
    email: string;
    telefone?: string | undefined;
    playnaquadraAtletaId: string | null;
    genero?: string | null;
  } = {
    nome: atletaUser.nome,
    email: atletaUser.email,
    telefone: atletaUser.telefone ?? undefined,
    playnaquadraAtletaId: atletaUser.playnaquadraAtletaId ?? null,
    genero: null,
  };

  const tokenPlay = request.cookies.get("play_token")?.value || "";
  if (tokenPlay) {
    try {
      const meRes = await playGetUsuarioLogado(tokenPlay);
      if (meRes.res.ok) {
        const identity = extractPlayIdentity(meRes.data, tokenPlay);
        atletaLogado = {
          nome: identity.nome || atletaLogado.nome,
          email: identity.email || atletaLogado.email,
          telefone: identity.telefone || atletaLogado.telefone,
          playnaquadraAtletaId: identity.atletaId || atletaLogado.playnaquadraAtletaId,
          genero: identity.genero || atletaLogado.genero,
        };
      }
    } catch {
      // Se a sessão do Play não responder, segue com o espelho local.
    }
  }

  if (exigeDupla && atletaLogado.email.trim().toLowerCase() === parceiroEmail) {
    return NextResponse.json({ error: "O parceiro precisa ser diferente de você" }, { status: 400 });
  }

  // Resolve gênero do atleta logado e parceiro usando resolverGeneroAtleta com fallbacks cascata
  // (blindagem params.genero → carlaoBtOnline → Play busca → playGetAtletaById)
  let parceiroGeneroFinal: "MASCULINO" | "FEMININO" | null = null;
  try {
    // ===== ATLETA LOGADO =====
    const resAtleta = await resolverGeneroAtleta({
      nome: atletaLogadoNomeBody || atletaLogado.nome,
      email: atletaLogadoEmailBody || atletaLogado.email,
      telefone: atletaLogadoTelefoneBody || atletaLogado.telefone,
      playnaquadraAtletaId: atletaLogado.playnaquadraAtletaId,
      genero: generoAtletaLogadoBodyRaw || atletaLogado.genero,
    });
    if (resAtleta?.genero) {
      atletaLogado = { ...atletaLogado, genero: resAtleta.genero };
    }

    // ===== PARCEIRO =====
    if (exigeDupla && !parceiroGenero) {
      const resParceiro = await resolverGeneroAtleta({
        nome: parceiroNome,
        email: parceiroEmail,
        telefone: parceiroTelefone,
        playnaquadraAtletaId: parceiroPlayAtletaId,
        genero: parceiroGenero,
      });
      if (resParceiro?.genero) {
        parceiroGeneroFinal = resParceiro.genero;
      }
    }
  } catch {
    // Melhor esforço: não bloqueia fluxo
  }

  // Resolve qual genero do parceiro usar (variavel atualizada acima)
  const parceiroGeneroUsar = parceiroGeneroFinal ?? parceiroGenero;

  try {
    const inscricao = await inscricoesService.criar({
      torneioId: categoria.torneioId,
      categoriaId: categoria.id,
      equipeNome: equipeNome || undefined,
      atletaA: {
        nome: atletaLogado.nome,
        email: atletaLogado.email,
        telefone: atletaLogado.telefone,
        playnaquadraAtletaId: atletaLogado.playnaquadraAtletaId,
        genero: atletaLogado.genero ?? null,
        camisetaOpcao: match,
      },
      atletaB: exigeDupla
        ? {
            nome: parceiroNome || "",
            email: parceiroEmail || "",
            telefone: parceiroTelefone || undefined,
            playnaquadraAtletaId: parceiroPlayAtletaId,
            genero: parceiroGeneroUsar,
            camisetaOpcao: parceiroMatch,
          }
        : null,
      status: "APROVADA",
      peloAtleta: true,
    });
    after(() => avisarNovaInscricao(inscricao));

    if (match) {
      await db
        .insert(torneioAtletaPrefs)
        .values({ torneioId: torneio.id, usuarioId: auth.user.id, camisetaOpcao: match })
        .onConflictDoUpdate({
          target: [torneioAtletaPrefs.torneioId, torneioAtletaPrefs.usuarioId],
          set: { camisetaOpcao: match, atualizadoEm: new Date() },
        });
    }
    return NextResponse.json(inscricao, { status: 201 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Falha ao criar inscrição" }, { status: 400 });
  }
}
