import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth-request";
import { db } from "@/db";
import { categorias, esportes, inscricoes, partidas, torneios } from "@/db/schema";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { logosDaLiga, urlFundoLiga } from "@/services/card-liga.service";
import { categoriaConfigService, tipoParticipacaoEhDupla, tipoParticipacaoEhIndividual } from "@/services/categoria-config.service";

export async function GET(request: NextRequest) {
  const auth = await requireUser(request);
  if (auth instanceof NextResponse) return auth;

  const rows = await db
    .select({
      torneioId: torneios.id,
      torneioNome: torneios.nome,
      torneioSlug: torneios.slug,
      torneioDescricao: torneios.descricao,
      torneioDataInicio: torneios.dataInicio,
      torneioDataFim: torneios.dataFim,
      torneioLocal: torneios.local,
      torneioStatus: torneios.status,
      torneioOculto: torneios.oculto,
      torneioBannerUrl: torneios.bannerUrl,
      torneioLogoUrl: torneios.logoUrl,
      torneioSuperCampeonato: torneios.superCampeonato,
      torneioValorPrimeiraInscricao: torneios.valorPrimeiraInscricao,
      torneioValorInscricaoAdicional: torneios.valorInscricaoAdicional,
      torneioCamisetaOpcoes: torneios.camisetaOpcoes,
      torneioCapitaesGerenciamJogos: torneios.capitaesGerenciamJogos,
      torneioVagaPrazoHoras: torneios.vagaPrazoHoras,
      esporteNome: esportes.nome,
      categoriaId: categorias.id,
      categoriaNome: categorias.nome,
      categoriaSlug: categorias.slug,
      categoriaGenero: categorias.genero,
      categoriaValorInscricao: categorias.valorInscricao,
      categoriaVagasMaximas: categorias.vagasMaximas,
      categoriaDataHorario: categorias.dataHorario,
      categoriaPartidasGeradas: sql<number>`count(distinct ${partidas.id})`.as("categoria_partidas_geradas"),
      categoriaInscritos: sql<number>`count(distinct ${inscricoes.id}) filter (where ${inscricoes.status} in ('APROVADA', 'PENDENTE'))`.as("categoria_inscritos"),
      categoriaNaFila: sql<number>`count(distinct ${inscricoes.id}) filter (where ${inscricoes.status} = 'FILA_ESPERA')`.as("categoria_na_fila"),
    })
    .from(torneios)
    .leftJoin(esportes, eq(torneios.esporteId, esportes.id))
    .leftJoin(categorias, eq(categorias.torneioId, torneios.id))
    .leftJoin(partidas, eq(partidas.categoriaId, categorias.id))
    .leftJoin(inscricoes, eq(inscricoes.categoriaId, categorias.id))
    .where(
      and(
        inArray(torneios.status, ["ABERTO", "EM_ANDAMENTO"]),
        // torneio oculto so aparece para quem ja esta inscrito
        or(
          eq(torneios.oculto, false),
          sql`exists (select 1 from inscricoes i join equipe_integrantes e on e.equipe_id = i.equipe_id where i.torneio_id = ${torneios.id} and e.usuario_id = ${auth.user.id})`
        )
      )
    )
    .groupBy(torneios.id, esportes.nome, categorias.id)
    .orderBy(desc(torneios.criadoEm));

  const daLiga = await logosDaLiga([...new Set(rows.map((r) => r.torneioId))]);
  // etapa da Liga sem imagem enviada; a capa de torneio oculto so abre para quem administra
  const capaDaLiga = (r: (typeof rows)[number]) =>
    daLiga.has(r.torneioId) && !r.torneioOculto ? `${request.nextUrl.origin}${urlFundoLiga(r.torneioSlug)}?tipo=faixa` : null;

  const map = new Map<
    string,
    {
      id: string;
      nome: string;
      slug: string;
      descricao: string | null;
      dataInicio: any;
      dataFim: any;
      local: string;
      status: string;
      bannerUrl: string | null;
      logoUrl: string | null;
      superCampeonato: boolean;
      esporteNome: string | null;
      valorPrimeiraInscricao: string | null;
      valorInscricaoAdicional: string | null;
      camisetaOpcoes: string[] | null;
      capitaesGerenciamJogos: boolean;
      categorias: {
        id: string;
        nome: string;
        genero: string;
        tipoParticipacao?: "DUPLAS" | "DUPLAS_SORTEADAS" | "SIMPLES";
        valorInscricao: string | null;
        vagasMaximas: number | null;
        dataHorario: any;
        inscricoesAbertas: boolean;
      }[];
    }
  >();

  for (const r of rows) {
    const key = r.torneioId;
    const current =
      map.get(key) ??
      ({
        id: r.torneioId,
        nome: r.torneioNome,
        slug: r.torneioSlug,
        descricao: r.torneioDescricao ?? null,
        dataInicio: r.torneioDataInicio,
        dataFim: r.torneioDataFim,
        local: r.torneioLocal,
        status: r.torneioStatus,
        bannerUrl: r.torneioBannerUrl || capaDaLiga(r),
        logoUrl: r.torneioLogoUrl || (daLiga.get(r.torneioId) ?? null),
        superCampeonato: Boolean(r.torneioSuperCampeonato),
        valorPrimeiraInscricao: r.torneioValorPrimeiraInscricao ?? null,
        valorInscricaoAdicional: r.torneioValorInscricaoAdicional ?? null,
        camisetaOpcoes: (r.torneioCamisetaOpcoes as string[] | null) ?? null,
        capitaesGerenciamJogos: Boolean(r.torneioCapitaesGerenciamJogos),
        vagaPrazoHoras: r.torneioVagaPrazoHoras,
        esporteNome: r.esporteNome ?? null,
        categorias: [],
      } as any);

    if (!map.has(key)) map.set(key, current);

    if (r.categoriaId) {
      current.categorias.push({
        id: r.categoriaId,
        nome: r.categoriaNome ?? "",
        slug: r.categoriaSlug ?? "",
        genero: r.categoriaGenero ?? "",
        valorInscricao: r.categoriaValorInscricao ?? null,
        vagasMaximas: r.categoriaVagasMaximas ?? null,
        dataHorario: r.categoriaDataHorario ? (r.categoriaDataHorario as any) : null,
        inscritos: Number(r.categoriaInscritos || 0),
        naFila: Number(r.categoriaNaFila || 0),
        inscricoesAbertas: Number(r.categoriaPartidasGeradas || 0) === 0,
      });
    }
  }

  const torneiosResult = Array.from(map.values());
  const categoriaIds = torneiosResult.flatMap((torneio) => torneio.categorias.map((categoria) => categoria.id));
  const tipoPorCategoria = new Map<string, "DUPLAS" | "DUPLAS_SORTEADAS" | "SIMPLES">();
  await Promise.all(
    categoriaIds.map(async (categoriaId) => {
      const config = await categoriaConfigService.obterOuDefault(categoriaId);
      tipoPorCategoria.set(
        categoriaId,
        config.tipoParticipacao === "SIMPLES"
          ? "SIMPLES"
          : config.tipoParticipacao === "DUPLAS_SORTEADAS"
            ? "DUPLAS_SORTEADAS"
            : "DUPLAS"
      );
    })
  );
  for (const t of torneiosResult) {
    for (const categoria of t.categorias) {
      categoria.tipoParticipacao = tipoPorCategoria.get(categoria.id) ?? "DUPLAS";
    }
    t.categorias.sort((a, b) => {
      const ta = a.dataHorario ? new Date(a.dataHorario).getTime() : Number.POSITIVE_INFINITY;
      const tb = b.dataHorario ? new Date(b.dataHorario).getTime() : Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
      return (a.nome || "").localeCompare(b.nome || "");
    });
  }

  return NextResponse.json(torneiosResult, { headers: { "Cache-Control": "no-store", Vary: "Authorization" } });
}
