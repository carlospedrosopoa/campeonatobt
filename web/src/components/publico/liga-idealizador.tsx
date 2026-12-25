import { Check } from "lucide-react";

/** Mesmas credenciais do site do Play Na Quadra (site-pnq, src/lib/conteudo.ts). */
const CREDENCIAIS = [
  "Professor de beach tennis desde 2019",
  "Nível azul da CBT",
  "Franqueado da Escola Astra na região de Osório",
  "Sócio das duas Arenas Game Point de Osório",
  "Organizador de torneios em arenas do litoral norte gaúcho",
  "Desenvolvedor de sistemas há mais de 30 anos",
];

/** Liga que mostra quem a criou; as outras ligas do sistema nao tem esta area. */
export const LIGA_DO_CARLAO = "liga-play-na-quadra";

export function LigaIdealizador() {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white md:grid md:grid-cols-[2fr_3fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/fotos/carlao.webp"
        alt="Carlão jogando beach tennis"
        width={720}
        height={720}
        loading="lazy"
        className="aspect-square w-full object-cover md:aspect-auto md:h-full"
      />
      <div className="p-5 sm:p-8">
        <p className="text-xl font-bold leading-snug text-[#0c2340] sm:text-2xl">
          Carlão é o idealizador e desenvolvedor do ecossistema Play Na Quadra.
        </p>
        <p className="mt-3 text-slate-700">São sistemas que trabalham juntos: a gestão das arenas, os torneios e o aplicativo do atleta.</p>
        <p className="mt-3 text-slate-700">
          A Liga acontece sempre em arenas clientes do Play Na Quadra, o que possibilita um valor muito acessível para os atletas. Afinal, o Play Na Quadra e as arenas têm o mesmo objetivo: fortalecer o esporte na região.
        </p>
        <p className="mt-3 text-slate-700">
          As edições são regionais, para o atleta não precisar viajar longe a cada etapa. Esta é a edição do litoral norte gaúcho: mesmo que a Liga chegue a outras regiões, as etapas dela serão sempre aqui.
        </p>
        <ul className="mt-6 space-y-3">
          {CREDENCIAIS.map((c) => (
            <li key={c} className="flex items-start gap-3 text-slate-800">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#c2410c]" aria-hidden />
              {c}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
