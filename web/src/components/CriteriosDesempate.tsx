import { criteriosDesempateGrupo, NOTA_EMPATE_MULTIPLO, NOTA_ENTRE_GRUPOS, ROTULO_CRITERIO_DESEMPATE } from "@/lib/criterios-desempate";

/** Bloco recolhível com os critérios de desempate dos grupos, para mostrar aos atletas. */
export function CriteriosDesempate({ superCampeonato = false, className = "" }: { superCampeonato?: boolean; className?: string }) {
  const criterios = criteriosDesempateGrupo(superCampeonato);
  return (
    <details className={`group rounded-xl border border-slate-200 bg-white text-sm shadow-sm ${className}`}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 font-semibold text-slate-700 [&::-webkit-details-marker]:hidden">
        <span>Critérios de desempate</span>
        <span className="text-xs font-medium text-slate-500 group-open:hidden">ver</span>
        <span className="hidden text-xs font-medium text-slate-500 group-open:inline">fechar</span>
      </summary>
      <div className="space-y-2 border-t border-slate-100 px-4 py-3 text-slate-600">
        <ol className="list-decimal space-y-0.5 pl-5">
          {criterios.map((c) => (
            <li key={c}>{ROTULO_CRITERIO_DESEMPATE[c]}</li>
          ))}
        </ol>
        {criterios.includes("CONFRONTO_DIRETO") ? <p className="text-xs leading-relaxed text-slate-500">{NOTA_EMPATE_MULTIPLO}</p> : null}
        {!superCampeonato ? <p className="text-xs leading-relaxed text-slate-500">{NOTA_ENTRE_GRUPOS}</p> : null}
      </div>
    </details>
  );
}
