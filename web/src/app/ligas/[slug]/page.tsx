import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, MapPin, Smartphone, Trophy } from "lucide-react";
import { ContarAcessos } from "@/components/publico/contar-acessos";
import { LIGA_DO_CARLAO, LigaIdealizador } from "@/components/publico/liga-idealizador";
import { LigaRanking } from "@/components/publico/liga-ranking";
import { getAppAtletaUrl } from "@/lib/app-atleta-url";
import { agruparEtapas, contarEtapas, mesAno, textoDias, textoEtapas, textoQuando } from "@/lib/etapas-liga";
import { cn } from "@/lib/utils";
import { buscarLigaPublica, type EtapaPublica, type LigaPublica, type SituacaoEtapa } from "@/services/liga-publica.service";

export const dynamic = "force-dynamic";

const buscar = cache(buscarLigaPublica);
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ previa?: string | string[] }> };

async function ligaDaPagina({ params, searchParams }: Props) {
  const [{ slug }, { previa }] = await Promise.all([params, searchParams]);
  return buscar(slug, typeof previa === "string" ? previa : undefined);
}

/** Quem busca a imagem do link e o WhatsApp, de fora: o endereco vai completo e, na previa, com a chave. */
async function urlDaCapa({ params, searchParams }: Props) {
  const [{ slug }, { previa }] = await Promise.all([params, searchParams]);
  const chave = typeof previa === "string" ? `?previa=${encodeURIComponent(previa)}` : "";
  return `https://torneios.playnaquadra.com.br/api/public/ligas/${slug}/capa${chave}`;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const liga = await ligaDaPagina(props);
  if (!liga) return {};
  const description = liga.descricao?.split("\n")[0] || "Calendário das etapas, arenas e ranking individual.";
  return {
    title: `${liga.nome} | Play Na Quadra`,
    description,
    robots: liga.previa ? { index: false, follow: false } : undefined,
    openGraph: { title: liga.nome, description, images: [{ url: await urlDaCapa(props), width: 1200, height: 630 }] },
  };
}

const SITUACAO: Record<SituacaoEtapa, { rotulo: string; classe: string }> = {
  EM_BREVE: { rotulo: "Inscrições em breve", classe: "bg-slate-100 text-slate-600" },
  INSCRICOES: { rotulo: "Inscrições abertas", classe: "bg-green-100 text-green-800" },
  ACONTECENDO: { rotulo: "Em andamento", classe: "bg-blue-100 text-blue-800" },
  ENCERRADA: { rotulo: "Encerrada", classe: "bg-slate-100 text-slate-600" },
  CANCELADA: { rotulo: "Cancelada", classe: "bg-red-100 text-red-700" },
};

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
      <div className="flex gap-4 lg:flex-col">
        <LogoArena nome={etapa.arena} logoUrl={etapa.arenaLogoUrl} className="h-24 w-24 sm:h-32 sm:w-32" />
        <div className="min-w-0 flex-1">
          <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold", s.classe)}>{s.rotulo}</span>
          <h4 className="mt-1 text-lg font-bold leading-snug text-[#0c2340]">
            {etapa.nivel ? `Categoria ${etapa.nivel}` : etapa.arena}
          </h4>
          <p className="text-sm text-slate-600">
            {[etapa.nivel && `Sede: ${etapa.arena}`, !etapa.semData && textoDias(etapa.dias)].filter(Boolean).join(" · ")}
          </p>
          {etapa.semData && (
            <p className="text-sm font-medium text-amber-800">{mesAno(etapa.dias[0])}: data ainda não definida pela arena</p>
          )}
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
              data-acesso="INSCREVER"
              data-etapa={etapa.id}
              className="inline-flex h-10 items-center rounded-lg bg-[#c2410c] px-4 text-sm font-semibold text-white hover:bg-[#9a3412]"
            >
              Inscrever minha dupla
            </a>
          )}
          <Link
            href={`/torneios/${etapa.slug}`}
            data-acesso="DETALHES"
            data-etapa={etapa.id}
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
          <div className={cn("grid gap-4 md:grid-cols-2", g.torneios.length > 2 && "lg:grid-cols-3")}>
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
  const comIdealizador = (await props.params).slug === LIGA_DO_CARLAO;
  const etapas = liga.temporadas.flatMap((t) => t.etapas);
  // primeira linha curta da descricao vira chamada, em destaque
  const linhas = (liga.descricao ?? "").split("\n");
  const chamada = linhas.length > 1 && linhas[0].length <= 90 ? linhas[0] : null;
  const descricao = chamada ? linhas.slice(1).join("\n") : liga.descricao;
  const temInscricao = etapas.some((e) => e.situacao === "INSCRICOES");
  const nadaAberto = etapas.every((e) => e.situacao === "EM_BREVE" || e.situacao === "CANCELADA");
  // antes da primeira etapa a tabela viria vazia: so as regras aparecem
  const temPontos = Boolean(liga.ranking?.categorias.some((c) => c.permanente.length > 0));
  const temporadas = [...liga.temporadas].reverse();
  // as arenas podem mudar de uma temporada para outra: vale a mais recente com etapas
  const temporadaAtual = temporadas.find((t) => t.etapas.length > 0);
  const numeroTemporada = temporadaAtual ? liga.temporadas.indexOf(temporadaAtual) + 1 : 0;
  const arenas = [...new Map((temporadaAtual?.etapas ?? []).map((e) => [e.arena.toLowerCase(), e])).values()];

  const passosApp = [
    {
      titulo: "Inscrição",
      texto: liga.prazoVagaHoras
        ? `Escolha a etapa, a categoria e a modalidade e informe sua dupla. A vaga fica garantida quando um dos dois pagar, em até ${liga.prazoVagaHoras} horas. Depois desse prazo, vocês continuam inscritos, mas perdem a vaga se a categoria encher e outra dupla estiver esperando. Caso não haja vaga, sua dupla fica na lista de espera e só paga se for chamada.`
        : "Escolha a etapa, a categoria e a modalidade, confirme sua dupla e garanta a vaga.",
    },
    { titulo: "Seus jogos", texto: "Consulte sua chave, os adversários, o horário previsto e a quadra." },
    ...(liga.atletaInformaPlacar
      ? [{ titulo: "Placar", texto: "Ao sair da quadra, você mesmo informa o placar, e a classificação da chave é atualizada." }]
      : []),
  ];
  const destinos = liga.inscricao
    ? [
        { nome: "Arena sede", valor: liga.inscricao.arena, texto: "Quadras, iluminação, estrutura e apoio local para receber a etapa." },
        { nome: "Operação e troféus", valor: liga.inscricao.operacao, texto: "Organização da etapa e os troféus, personalizados com a marca da arena sede." },
        { nome: "Play Na Quadra", valor: liga.inscricao.plataforma, texto: "Tecnologia em gestão de arenas, eventos esportivos e atletas." },
      ].filter((d) => d.valor > 0)
    : [];

  const secoes = [
    ...(liga.inscricao ? [{ id: "inscricao", nome: "Inscrição" }] : []),
    { id: "calendario", nome: "Calendário" },
    ...(liga.ranking?.categorias.length
      ? [
          ...(temPontos ? [{ id: "ranking", nome: "Ranking" }] : []),
          { id: "como-funciona", nome: temPontos ? "Como funciona" : "Ranking" },
        ]
      : []),
    { id: "participar", nome: "Como participar" },
    { id: "arenas", nome: "Arenas" },
    ...(comIdealizador ? [{ id: "quem-faz", nome: "Quem faz" }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {!liga.previa && <ContarAcessos slug={(await props.params).slug} />}
      {liga.previa && (
        <p className="bg-amber-100 px-4 py-3 text-center text-sm text-amber-950">
          <strong>Prévia.</strong> Só quem tem este link vê a página. Para abrir a todos, use o botão "Publicar página" na tela da liga.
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
              {chamada && <p className="mt-3 max-w-2xl text-balance text-xl font-semibold sm:text-2xl">{chamada}</p>}
              {descricao && <p className="mt-3 max-w-2xl whitespace-pre-line text-slate-200">{descricao}</p>}
            </div>
          </div>
          <ul aria-label="Arenas da Liga" className="mt-8 grid max-w-2xl grid-cols-4 gap-3 sm:gap-6">
            {arenas.map((a) => (
              <li key={a.arena} className="text-center">
                <LogoArena nome={a.arena} logoUrl={a.arenaLogoUrl} className="mx-auto h-16 w-16 border-0 sm:h-24 sm:w-24" />
                {/* no Play algumas arenas tem um numero no fim do nome ("Arena Game Point - 030") */}
                <p className="mt-2 text-xs font-semibold leading-tight text-slate-200 sm:text-sm">{a.arena.replace(/\s*-\s*\d+$/, "")}</p>
              </li>
            ))}
          </ul>
          {nadaAberto && (
            <p className="mt-6 max-w-2xl text-slate-200">
              <strong className="text-white">Inscrições em breve.</strong> Elas serão feitas pelo aplicativo do atleta. Enquanto isso, confira as datas e como a Liga funciona.
            </p>
          )}
          <a
            href={temInscricao ? hrefApp : "#calendario"}
            data-acesso={temInscricao ? "INSCREVER" : undefined}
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
        {liga.inscricao && (
          <section id="inscricao" className="scroll-mt-20">
            <Titulo>Você sabe para onde vai a sua inscrição</Titulo>
            <div className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 md:grid-cols-[2fr_3fr] md:gap-10">
              <div>
                <p className="text-4xl font-bold tracking-tight text-[#0c2340] sm:text-5xl">{reais(liga.inscricao.total)}</p>
                <p className="mt-2 font-semibold text-slate-900">por atleta, em cada modalidade</p>
                <p className="mt-1 text-slate-600">O valor é o mesmo em todas as etapas e categorias.</p>
                {liga.inscricao.arena > liga.inscricao.total / 2 && (
                  <p className="mt-5 text-slate-700">
                    A maior parte fica com a arena que recebe você. É assim que a Liga mantém um valor justo e ajuda a fortalecer o esporte na região.
                  </p>
                )}
              </div>
              <ul className="divide-y divide-slate-100">
                {destinos.map((d) => (
                  <li key={d.nome} className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
                    <span>
                      <span className="block font-semibold text-slate-900">{d.nome}</span>
                      <span className="block text-sm text-slate-600">{d.texto}</span>
                    </span>
                    <span className="shrink-0 text-lg font-bold tabular-nums text-[#0c2340]">{reais(d.valor)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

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
            {temPontos && (
              <section id="ranking" className="scroll-mt-20">
                <Titulo>Ranking individual</Titulo>
                <LigaRanking ranking={liga.ranking} />
              </section>
            )}
            <section id="como-funciona" className="scroll-mt-20">
              <Titulo>Como funciona o ranking</Titulo>
              {!temPontos && (
                <p className="mb-6 max-w-prose text-slate-700">
                  A classificação aparece aqui depois da primeira etapa, com um ranking para cada categoria: {liga.ranking.categorias.map((c) => c.nome).join(", ")}.
                </p>
              )}
              <ComoFunciona ranking={liga.ranking} />
            </section>
          </>
        )}

        <section id="participar" className="scroll-mt-20">
          <Titulo>Como participar</Titulo>
          <p className="max-w-prose text-slate-700">
            {nadaAberto
              ? "As inscrições ainda não abriram. Quando abrirem, tudo será feito pelo aplicativo do atleta, e você já pode deixar seu cadastro pronto."
              : "Tudo é feito pelo aplicativo do atleta."}
            {liga.limiteDuplas ? ` Cada modalidade tem no máximo ${liga.limiteDuplas} duplas, para você não passar o dia esperando para jogar.` : ""}
          </p>
          <dl className="mt-5 grid gap-x-8 gap-y-4 md:grid-cols-3">
            {passosApp.map((p) => (
              <div key={p.titulo}>
                <dt className="font-semibold text-slate-900">{p.titulo}</dt>
                <dd className="text-slate-600">{p.texto}</dd>
              </div>
            ))}
          </dl>
          <a
            href={hrefApp}
            data-acesso={temInscricao ? "INSCREVER" : undefined}
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-[#0c2340] px-5 font-semibold text-white hover:bg-[#12305a]"
          >
            <Smartphone className="h-5 w-5" />
            Abrir o aplicativo do atleta
          </a>
        </section>

        <section id="arenas" className="scroll-mt-20">
          <Titulo>{numeroTemporada ? `Arenas da Liga - ${numeroTemporada}ª Temporada` : "Arenas da Liga"}</Titulo>
          <ul className={cn("grid grid-cols-2 gap-6 sm:grid-cols-3", arenas.length === 4 ? "sm:grid-cols-4" : "lg:grid-cols-5")}>
            {arenas.map((a) => (
              <li key={a.arena} className="text-center">
                <LogoArena nome={a.arena} logoUrl={a.arenaLogoUrl} className="mx-auto h-28 w-28" />
                <p className="mt-2 font-semibold text-slate-800">{a.arena}</p>
              </li>
            ))}
          </ul>
        </section>

        {comIdealizador && (
          <section id="quem-faz" className="scroll-mt-20">
            <Titulo>Quem está por trás da Liga</Titulo>
            <LigaIdealizador />
          </section>
        )}
      </div>
    </div>
  );
}
