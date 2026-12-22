/**
 * A etapa e a rodada do circuito: junta um torneio de cada nivel (D numa sede, C em outra).
 * O n-esimo torneio de cada nivel, na ordem recebida (por data), pertence a n-esima etapa da temporada.
 * Devolve na ordem das etapas e, dentro delas, D antes de C.
 */
export function numerarEtapas<T extends { nivel: string | null }>(torneiosPorData: T[]): (T & { numero: number })[] {
  const porNivel = new Map<string, number>();
  return torneiosPorData
    .map((t) => {
      const nivel = t.nivel ?? "";
      const numero = (porNivel.get(nivel) ?? 0) + 1;
      porNivel.set(nivel, numero);
      return { ...t, numero };
    })
    .sort((a, b) => a.numero - b.numero || (b.nivel ?? "").localeCompare(a.nivel ?? ""));
}

/** Junta os torneios ja numerados em etapas, na ordem. */
export function agruparEtapas<T extends { numero: number }>(torneios: T[]): { numero: number; torneios: T[] }[] {
  const numeros = [...new Set(torneios.map((t) => t.numero))].sort((a, b) => a - b);
  return numeros.map((numero) => ({ numero, torneios: torneios.filter((t) => t.numero === numero) }));
}

export function contarEtapas(torneios: { numero: number }[]) {
  return new Set(torneios.map((t) => t.numero)).size;
}

/** "1 etapa" / "5 etapas" */
export function textoEtapas(n: number) {
  return `${n} ${n === 1 ? "etapa" : "etapas"}`;
}

/** Troca, no texto, os nomes da sede antiga pelo da nova e o numero da etapa. */
export function textoDaNovaEtapa(texto: string, sedeAntiga: string[], sedeNova: string, numero: number) {
  // de uma vez so e do nome maior para o menor, para um nome nao ser trocado dentro do outro
  const nomes = sedeAntiga
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const t = nomes.length ? texto.replace(new RegExp(nomes.join("|"), "gi"), () => sedeNova) : texto;
  return t.replace(/\d+\s*ª(\s+etapa)/gi, `${numero}ª$1`);
}
