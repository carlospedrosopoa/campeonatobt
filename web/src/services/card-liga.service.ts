import { and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { arenas, categorias, ligaEtapas, ligaTemporadas, ligas, torneios } from "@/db/schema";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import type { DadosDivulgacao, DadosFundoLiga } from "@/lib/card-liga-desenho";
import { diasDaEtapa, numerarEtapas, semDataDefinida } from "@/lib/etapas-liga";
import { arenasDoPlay } from "@/services/arenas-play.service";

export type CardLiga = {
  logoLigaUrl: string | null;
  logoArenaUrl: string | null;
  fundo: Omit<DadosFundoLiga, "logoLiga" | "logoArena">;
  divulgacao: DadosDivulgacao;
};

const SITE = "torneios.playnaquadra.com.br";

/**
 * Versao clara de logos que somem no tamanho do card. A chave e a imagem do cadastro do Play:
 * se a arena trocar o logo la, o novo passa a valer sozinho.
 */
const LOGO_NO_CARD: Record<string, string> = {
  // Arena BT Osorio
  "https://storage.googleapis.com/my-image-database-bucket/points/1c858d71-d340-4ee8-bcfd-a2a11a7cd0d0.jpeg": `https://${SITE}/logos/arena-bt-osorio-claro.png`,
};

export function logoNoCard(url: string) {
  return LOGO_NO_CARD[url] ?? url;
}

export function urlFundoLiga(slug: string) {
  return `/api/v1/torneios/${slug}/card-liga`;
}

/** Fundo dos cards quando o torneio e etapa de liga e nao tem template proprio. */
export async function fundoLigaUrl(torneio: { id: string; slug: string; templateUrl: string | null }) {
  if (torneio.templateUrl) return null;
  const [etapa] = await db.select({ id: ligaEtapas.id }).from(ligaEtapas).where(eq(ligaEtapas.torneioId, torneio.id)).limit(1);
  return etapa ? urlFundoLiga(torneio.slug) : null;
}

/** Logo da liga de cada torneio que e etapa; os outros torneios ficam de fora do mapa. */
export async function logosDaLiga(torneioIds: string[]) {
  if (!torneioIds.length) return new Map<string, string | null>();
  const linhas = await db
    .select({ torneioId: ligaEtapas.torneioId, logoUrl: ligas.logoUrl })
    .from(ligaEtapas)
    .innerJoin(ligaTemporadas, eq(ligaTemporadas.id, ligaEtapas.temporadaId))
    .innerJoin(ligas, eq(ligas.id, ligaTemporadas.ligaId))
    .where(inArray(ligaEtapas.torneioId, torneioIds));
  return new Map(linhas.map((l) => [l.torneioId, l.logoUrl]));
}

/** Logos das arenas que sediam a temporada deste torneio: a sede dele primeiro, as outras por data. */
export async function logosArenasDaTemporada(torneioId: string): Promise<string[]> {
  const [etapa] = await db
    .select({ temporadaId: ligaEtapas.temporadaId, sede: torneios.pointIdSede })
    .from(ligaEtapas)
    .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
    .where(eq(ligaEtapas.torneioId, torneioId))
    .limit(1);
  if (!etapa) return [];
  const linhas = await db
    .select({ sede: torneios.pointIdSede })
    .from(ligaEtapas)
    .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
    .where(and(eq(ligaEtapas.temporadaId, etapa.temporadaId), isNotNull(torneios.pointIdSede), ne(torneios.status, "CANCELADO")))
    .orderBy(asc(torneios.dataInicio), asc(torneios.nome));
  const sedes = [...new Set([etapa.sede, ...linhas.map((l) => l.sede)].filter((s) => s !== null))];
  if (!sedes.length) return [];
  const [play, copias] = await Promise.all([
    arenasDoPlay(),
    db
      .select({ pointId: arenas.pointId, logoUrl: arenas.logoUrl })
      .from(arenas)
      .where(and(inArray(arenas.pointId, sedes), isNotNull(arenas.logoUrl)))
      .orderBy(desc(arenas.criadoEm)),
  ]);
  return sedes.flatMap((s) => {
    const url = play.find((a) => a.id === s)?.logoUrl ?? copias.find((c) => c.pointId === s)?.logoUrl;
    return url ? [logoNoCard(url)] : [];
  });
}

/** O que os cards da etapa mostram; null se o torneio nao e etapa de liga. */
export async function cardLigaDoTorneio(torneioId: string): Promise<CardLiga | null> {
  const [t] = await db
    .select({
      temporadaId: ligaEtapas.temporadaId,
      nivel: ligaEtapas.nivel,
      logoLiga: ligas.logoUrl,
      data: torneios.dataInicio,
      dataProvisoria: ligaEtapas.dataProvisoria,
      local: torneios.local,
      sede: torneios.pointIdSede,
      valorPrimeira: torneios.valorPrimeiraInscricao,
      valorAdicional: torneios.valorInscricaoAdicional,
    })
    .from(ligaEtapas)
    .innerJoin(ligaTemporadas, eq(ligaTemporadas.id, ligaEtapas.temporadaId))
    .innerJoin(ligas, eq(ligas.id, ligaTemporadas.ligaId))
    .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
    .where(eq(ligaEtapas.torneioId, torneioId))
    .limit(1);
  if (!t) return null;

  const [daTemporada, cats, copias, play] = await Promise.all([
    db
      .select({ torneioId: ligaEtapas.torneioId, nivel: ligaEtapas.nivel })
      .from(ligaEtapas)
      .innerJoin(torneios, eq(torneios.id, ligaEtapas.torneioId))
      .where(eq(ligaEtapas.temporadaId, t.temporadaId))
      .orderBy(asc(torneios.dataInicio), asc(torneios.nome)),
    db
      .select({ nome: categorias.nome, dataHorario: categorias.dataHorario, valor: categorias.valorInscricao, vagas: categorias.vagasMaximas })
      .from(categorias)
      .where(eq(categorias.torneioId, torneioId))
      .orderBy(asc(categorias.dataHorario), asc(categorias.nome)),
    t.sede
      ? db
          .select({ logoUrl: arenas.logoUrl })
          .from(arenas)
          .where(and(eq(arenas.pointId, t.sede), isNotNull(arenas.logoUrl)))
          .orderBy(desc(arenas.criadoEm))
          .limit(1)
      : [],
    t.sede ? arenasDoPlay() : [],
  ]);

  const semData = semDataDefinida({ dataProvisoria: t.dataProvisoria, dataInicio: t.data });
  // o valor do torneio vale antes do valor das categorias, como na inscricao
  const primeira = Number(t.valorPrimeira ?? 0);
  const adicional = Number(t.valorAdicional ?? 0);
  const iguais = <T,>(v: T[]) => (new Set(v).size === 1 ? v[0] : null);
  const valor = primeira || Number(iguais(cats.map((c) => c.valor)) ?? 0) || null;

  const logoArena = play.find((a) => a.id === t.sede)?.logoUrl ?? copias[0]?.logoUrl ?? null;

  return {
    logoLigaUrl: t.logoLiga,
    logoArenaUrl: logoArena && logoNoCard(logoArena),
    fundo: {
      arena: t.local.trim(),
      etapa: numerarEtapas(daTemporada).find((e) => e.torneioId === torneioId)?.numero ?? 1,
      nivel: t.nivel,
      semData,
      dias: semData
        ? [t.data]
        : diasDaEtapa(
            cats.map((c) => c.dataHorario),
            t.data
          ),
      site: SITE,
    },
    divulgacao: {
      categorias: cats.map((c) => ({ nome: c.nome, dataHorario: semData ? null : (c.dataHorario?.toISOString() ?? null) })),
      valor,
      detalheValor: primeira && adicional !== primeira ? "por atleta, na 1ª inscrição" : "por atleta, em cada modalidade",
      vagas: iguais(cats.map((c) => c.vagas)),
      linkInscricao: getAppAtletaUrl().replace(/^https?:\/\//, ""),
    },
  };
}
