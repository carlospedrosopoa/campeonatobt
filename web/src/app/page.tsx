import Link from "next/link";
import { LigasDestaque } from "@/components/publico/ligas-destaque";
import { LinkSecao, SecaoTorneios, SITUACOES } from "@/components/publico/torneios-por-situacao";
import { torneioResultadosService } from "@/services/torneio-resultados.service";
import { listarTorneiosPublicos } from "@/services/torneios-publicos.service";

export const dynamic = "force-dynamic";

/** Os ultimos resultados; os demais ficam em /torneios. */
const ENCERRADOS_NO_INICIO = 3;

export default async function Home() {
  const torneios = await listarTorneiosPublicos();
  const secoes = SITUACOES.map((s) => {
    const lista = torneios.filter((t) => t.situacao === s.id);
    return { ...s, lista: s.id === "ENCERRADO" ? lista.slice(0, ENCERRADOS_NO_INICIO) : lista };
  }).filter((s) => s.lista.length > 0 || s.id === "INSCRICOES");
  const podios = await torneioResultadosService.listarPodiosPorTorneioIds(
    secoes.filter((s) => s.id === "ENCERRADO").flatMap((s) => s.lista.map((t) => t.id))
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <section className="bg-[#0c2340] text-white">
        <div className="container mx-auto px-4 py-12 md:px-6 md:py-16">
          <h1 className="max-w-3xl text-balance text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
            Gerencie seus Torneios com Nível Profissional
          </h1>
          <p className="mt-4 max-w-2xl text-slate-300 md:text-lg">
            A plataforma completa para Beach Tennis, Padel, Vôlei e muito mais. Inscrições, chaves automáticas e resultados em tempo
            real.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/torneios"
              className="inline-flex h-11 items-center rounded-lg bg-[#c2410c] px-6 text-sm font-semibold text-white hover:bg-[#9a3412]"
            >
              Buscar torneios
            </Link>
            <Link
              href="/organizador"
              className="inline-flex h-11 items-center rounded-lg border border-white/30 px-6 text-sm font-semibold text-white hover:bg-white/10"
            >
              Sou organizador
            </Link>
          </div>
        </div>
      </section>

      <div className="container mx-auto space-y-10 px-4 py-8 md:px-6 md:py-10">
        <LigasDestaque />
        {secoes.map((s) => (
          <SecaoTorneios key={s.id} situacao={s} torneios={s.lista} podios={podios}>
            {s.id === "ENCERRADO" && <LinkSecao href="/torneios?situacao=encerrados">Ver todos os encerrados</LinkSecao>}
          </SecaoTorneios>
        ))}
      </div>
    </div>
  );
}
