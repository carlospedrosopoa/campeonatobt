import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, MapPin, Smartphone, Trophy } from "lucide-react";
import { LigaRanking } from "@/components/publico/liga-ranking";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import { agruparEtapas, contarEtapas, textoDias, textoEtapas } from "@/lib/etapas-liga";
import { cn } from "@/lib/utils";
import { buscarLigaPublica, type EtapaPublica, type LigaPublica, type SituacaoEtapa } from "@/services/liga-publica.service";

export const dynamic = "force-dynamic";

const buscar = cache(buscarLigaPublica);
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ previa?: string | string[] }> };

async function ligaDaPagina({ params, searchParams }: Props) {
  const [{ slug }, { previa }] = await Promise.all([params, searchParams]);
  return buscar(slug, typeof previa === "string" ? previa : undefined);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const liga = await ligaDaPagina(props);
  if (!liga) return {};
  const description = liga.descricao?.split("\n")[0] || "Calendário das etapas, arenas e ranking individual.";
  return {
    title: `${liga.nome} | Play Na Quadra`,
    description,
    robots: liga.previa ? { index: false, follow: false } : undefined,
    openGraph: { title: liga.nome, description, images: liga.logoUrl ? [liga.logoUrl] : undefined },
  };
}

const SITUACAO: Record<SituacaoEtapa, { rotulo: string; classe: string }> = {
  EM_BREVE: { rotulo: "Em breve", classe: "bg-slate-100 text-slate-600" },
  INSCRICOES: { rotulo: "Inscrições abertas", classe: "bg-green-100 text-green-800" },
  ACONTECENDO: { rotulo: "Em andamento", classe: "bg-blue-100 text-blue-800" },
  ENCERRADA: { rotulo: "Encerrada", classe: "bg-slate-100 text-slate-600" },
  CANCELADA: { rotulo: "Cancelada", classe: "bg-red-100 text-red-700" },
};

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "2027-01-31" -> "Janeiro de 2027" (sem passar por fuso). */
function mesAno(data: string) {
  const [ano, mes] = data.split("-").map(Number);
  const nome = new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${nome[0].toUpperCase()}${nome.slice(1)} de ${ano}`;
}

function LogoArena({ nome, logoUrl, className }: { nome: string; logoUrl: string | null; className?: string }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt="" loading="lazy" className={cn("shrink-0 rounded-xl border border-slate-200 bg-white object-cover", className)} />;
  }
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400", className)} title={nome}>
      <MapPin className="h-6 w-6" />
    </span>
  );
}

function CardEtapa({ etapa, hrefApp }: { etapa: EtapaPublica; hrefApp: string }) {
  const s = SITUACAO[etapa.situacao];
  return (
    <article className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex gap-4">
        <LogoArena nome={etapa.arena} logoUrl={etapa.arenaLogoUrl} className="h-16 w-16" />
        <div className="min-w-0 flex-1">
          <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", s.classe)}>{s.rotulo}</span>
          <h4 className="mt-1 text-lg font-bold leading-snug text-[#0c2340]">
            {etapa.nivel ? `Categoria ${etapa.nivel}` : etapa.arena}
          </h4>
          <p className="text-sm text-slate-600">
            {etapa.nivel ? `Sede: ${etapa.arena} · ` : ""}
            {textoDias(etapa.dias)}
          </p>
          {etapa.modalidades.length > 0 && <p className="text-sm text-slate-600">{etapa.modalidades.join(", ")}</p>}
        </div>
      </div>
      {etapa.podios.length > 0 && (
        <ul className="space-y-2 border-t border-slate-100 pt-3 text-sm">
          {etapa.podios.map((p) => (
            <li key={p.categoria}>
              <span className="block text-xs text-slate-500">{p.categoria}</span>
              <span className="flex items-start gap-1.5 font-semibold text-slate-900">
                <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                {p.campeao}
              </span>
              <span className="block pl-[1.375rem] text-slate-600">Vice: {p.vice}</span>
            </li>
          ))}
        </ul>
      )}
      {etapa.slug && etapa.situacao !== "CANCELADA" && (
        <div className="mt-auto flex flex-wrap gap-2">
          {etapa.situacao === "INSCRICOES" && (
            <a
              href={hrefApp}
              className="inline-flex h-10 items-center rounded-lg bg-[#c2410c] px-4 text-sm font-semibold text-white hover:bg-[#9a3412]"
            >
              Inscrever minha dupla
            </a>
          )}
          <Link
            href={`/torneios/${etapa.slug}`}
            className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {etapa.situacao === "INSCRICOES" ? "Ver detalhes" : etapa.situacao === "ACONTECENDO" ? "Acompanhar jogos" : "Ver resultados"}
          </Link>
        </div>
      )}
    </article>
  );
}

function Calendario({ etapas, hrefApp }: { etapas: EtapaPublica[]; hrefApp: string }) {
  return (
    <div className="space-y-8">
      {agruparEtapas(etapas).map((g) => (
        <div key={g.numero}>
          <h3 className="mb-3 text-lg font-bold text-slate-900">
            {g.numero}ª Etapa{" "}
            <span className="font-normal text-slate-600">
              · {[...new Set(g.torneios.flatMap((e) => e.dias.map((d) => d.slice(0, 7))))].sort().map(mesAno).join(" e ")}
            </span>
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {g.torneios.map((e) => (
              <CardEtapa key={e.id} etapa={e} hrefApp={hrefApp} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="mb-6 text-2xl font-bold tracking-tight text-[#0c2340] sm:text-3xl">{children}</h2>;
}

function ComoFunciona({ ranking }: { ranking: NonNullable<LigaPublica["ranking"]> }) {
  const regras: { titulo: string; texto: string }[] = [
    {
      titulo: "Os pontos são seus",
      texto: "O ranking é individual. Os dois atletas da dupla recebem os mesmos pontos, e você pode trocar de dupla de uma etapa para outra.",
    },
    {
      titulo: "Cada categoria tem o seu ranking",
      texto: "Quem joga duas modalidades, como Masculino e Mista, pontua separadamente em cada uma.",
    },
    {
      titulo: "Os pontos entram depois da final",
      texto: "Você não precisa se cadastrar no ranking: basta jogar. A organização lança os pontos quando a categoria termina.",
    },
    {
      titulo: "Em caso de empate",
      texto: "Fica na frente quem tem a melhor colocação em uma etapa. Se continuar empatado, quem jogou mais etapas e, depois, quem jogou a etapa mais recente.",
    },
  ];
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {ranking.pontos.length > 0 && (
        <table className="h-fit w-full overflow-hidden rounded-2xl border border-slate-200 bg-white text-left">
          <caption className="sr-only">Pontos por colocação em cada etapa</caption>
          <thead className="bg-[#0c2340] text-sm text-white">
            <tr>
              <th className="px-5 py-3 font-semibold">Onde a dupla chegou</th>
              <th className="px-5 py-3 text-right font-semibold">Pontos</th>
            </tr>
          </thead>
          <tbody>
            {ranking.pontos.map((p) => (
              <tr key={p.faixa} className="border-t border-slate-100">
                <td className="px-5 py-3 text-slate-700">{p.faixa}</td>
                <td className="px-5 py-3 text-right font-bold tabular-nums text-[#0c2340]">{p.pontos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="space-y-5">
        {regras.map((r) => (
          <div key={r.titulo}>
            <dt className="font-semibold text-slate-900">{r.titulo}</dt>
            <dd className="mt-1 max-w-prose text-slate-600">{r.texto}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default async function LigaPublicaPage(props: Props) {
  const liga = await ligaDaPagina(props);
  if (!liga) notFound();

  const hrefApp = getAppAtletaUrl();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const etapas = liga.temporadas.flatMap((t) => t.etapas);
  // a proxima etapa e a do torneio mais perto; junta as outras categorias dela que ainda vao acontecer
  const futuras = liga.temporadas
    .flatMap((t) => t.etapas.map((e) => ({ ...e, temporadaId: t.id })))
    .filter((e) => e.situacao !== "ENCERRADA" && e.situacao !== "CANCELADA" && e.dias[e.dias.length - 1] >= hoje);
  const proxima = [...futuras].sort((a, b) => a.dias[0].localeCompare(b.dias[0]))[0];
  const proximas = futuras.filter((e) => e.temporadaId === proxima.temporadaId && e.numero === proxima.numero);
  const mesmaData = proximas.every((e) => textoDias(e.dias) === textoDias(proxima.dias));
  const temInscricao = etapas.some((e) => e.situacao === "INSCRICOES");
  const temporadas = [...liga.temporadas].reverse();
  const arenas = [...new Map(etapas.map((e) => [e.arena.toLowerCase(), e])).values()];

  const passosApp = [
    { titulo: "Inscrição", texto: "Escolha a etapa, a categoria e a modalidade, confirme sua dupla e garanta a vaga." },
    { titulo: "Seus jogos", texto: "Consulte sua chave, os adversários, o horário previsto e a quadra." },
    ...(liga.atletaInformaPlacar
      ? [{ titulo: "Placar", texto: "Ao sair da quadra, você mesmo informa o placar, e a classificação da chave é atualizada." }]
      : []),
  ];
  const destinos = liga.inscricao
    ? [
        { nome: "Arena sede", valor: liga.inscricao.arena, texto: "Quadras, iluminação, estrutura e apoio local para receber a etapa." },
        { nome: "Operação e troféus", valor: liga.inscricao.operacao, texto: "Organização da etapa e os troféus, personalizados com a marca da arena sede." },
        { nome: "Tecnologia Play Na Quadra", valor: liga.inscricao.plataforma, texto: "O aplicativo do atleta, o chaveamento e o histórico do ranking individual." },
      ].filter((d) => d.valor > 0)
    : [];

  const secoes = [
    { id: "calendario", nome: "Calendário" },
    ...(liga.ranking?.categorias.length
      ? [
          { id: "ranking", nome: "Ranking" },
          { id: "como-funciona", nome: "Como funciona" },
        ]
      : []),
    { id: "participar", nome: "Como participar" },
    { id: "arenas", nome: "Arenas" },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {liga.previa && (
        <p className="bg-amber-100 px-4 py-3 text-center text-sm text-amber-950">
          <strong>Prévia.</strong> Só quem tem este link vê a página. Ela fica pública quando a primeira etapa for publicada.
        </p>
      )}
      <header className="bg-[#0c2340] text-white">
        <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            {liga.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={liga.logoUrl} alt="" className="h-24 w-24 shrink-0 rounded-2xl bg-white object-contain sm:h-32 sm:w-32" />
            )}
            <div>
              <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">{liga.nome}</h1>
              {liga.descricao && <p className="mt-3 max-w-2xl whitespace-pre-line text-slate-200">{liga.descricao}</p>}
            </div>
          </div>
          {proximas.length > 0 && (
            <div className="mt-8 rounded-2xl bg-white/10 p-4 sm:p-5">
              <p className="text-sm text-slate-300">
                Próxima: {proxima.numero}ª Etapa{mesmaData && ` · ${textoDias(proxima.dias)}`}
              </p>
              <ul className="mt-1 space-y-1 text-lg font-semibold">
                {proximas.map((e) => (
                  <li key={e.id}>{[e.nivel && `Categoria ${e.nivel}`, e.arena, !mesmaData && textoDias(e.dias)].filter(Boolean).join(" · ")}</li>
                ))}
              </ul>
            </div>
          )}
          <a
            href={temInscricao ? hrefApp : "#calendario"}
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-[#c2410c] px-6 font-semibold text-white hover:bg-[#9a3412]"
          >
            {temInscricao ? "Inscrever minha dupla" : "Ver o calendário"}
            <ArrowRight className="h-5 w-5" />
          </a>
        </div>
        <nav aria-label="Seções" className="border-t border-white/10">
          <ul className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2">
            {secoes.map((s) => (
              <li key={s.id} className="shrink-0">
                <a href={`#${s.id}`} className="block px-3 py-3 text-sm font-semibold text-slate-200 hover:text-white">
                  {s.nome}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <div className="mx-auto max-w-5xl space-y-16 px-4 py-12">
        <section id="calendario" className="scroll-mt-20">
          <Titulo>Calendário</Titulo>
          {temporadas.map((t, i) =>
            i === 0 ? (
              <div key={t.id}>
                {temporadas.length > 1 && <p className="mb-4 text-lg font-semibold text-slate-800">{t.nome}</p>}
                <Calendario etapas={t.etapas} hrefApp={hrefApp} />
              </div>
            ) : (
              <details key={t.id} className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <summary className="cursor-pointer font-semibold text-slate-800">
                  {t.nome} ({textoEtapas(contarEtapas(t.etapas))})
                </summary>
                <div className="mt-5">
                  <Calendario etapas={t.etapas} hrefApp={hrefApp} />
                </div>
              </details>
            )
          )}
        </section>

        {liga.ranking && liga.ranking.categorias.length > 0 && (
          <>
            <section id="ranking" className="scroll-mt-20">
              <Titulo>Ranking individual</Titulo>
              <LigaRanking ranking={liga.ranking} />
            </section>
            <section id="como-funciona" className="scroll-mt-20">
              <Titulo>Como funciona o ranking</Titulo>
              <ComoFunciona ranking={liga.ranking} />
            </section>
          </>
        )}

        <section id="participar" className="scroll-mt-20">
          <Titulo>Como participar</Titulo>
          <div className="grid gap-8 lg:grid-cols-2">
            <div>
              <p className="max-w-prose text-slate-700">
                Tudo é feito pelo aplicativo do atleta.
                {liga.limiteDuplas ? ` Cada modalidade tem no máximo ${liga.limiteDuplas} duplas, para você não passar o dia esperando para jogar.` : ""}
              </p>
              <dl className="mt-5 space-y-4">
                {passosApp.map((p) => (
                  <div key={p.titulo}>
                    <dt className="font-semibold text-slate-900">{p.titulo}</dt>
                    <dd className="text-slate-600">{p.texto}</dd>
                  </div>
                ))}
              </dl>
              <a
                href={hrefApp}
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-[#0c2340] px-5 font-semibold text-white hover:bg-[#12305a]"
              >
                <Smartphone className="h-5 w-5" />
                Abrir o aplicativo do atleta
              </a>
            </div>
            {liga.inscricao && (
              <div className="h-fit rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <p className="text-slate-600">Inscrição por atleta, em cada modalidade</p>
                <p className="text-4xl font-bold tracking-tight text-[#0c2340]">{reais(liga.inscricao.total)}</p>
                <p className="mt-5 font-semibold text-slate-900">Para onde vai esse valor</p>
                <ul className="mt-2 divide-y divide-slate-100">
                  {destinos.map((d) => (
                    <li key={d.nome} className="flex items-start justify-between gap-4 py-3">
                      <span>
                        <span className="block font-medium text-slate-800">{d.nome}</span>
                        <span className="block text-sm text-slate-600">{d.texto}</span>
                      </span>
                      <span className="shrink-0 font-semibold tabular-nums text-slate-900">{reais(d.valor)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        <section id="arenas" className="scroll-mt-20">
          <Titulo>Arenas da Liga</Titulo>
          <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-5">
            {arenas.map((a) => (
              <li key={a.arena} className="text-center">
                <LogoArena nome={a.arena} logoUrl={a.arenaLogoUrl} className="mx-auto h-28 w-28" />
                <p className="mt-2 font-semibold text-slate-800">{a.arena}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
