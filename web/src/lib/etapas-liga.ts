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

/** Dia (AAAA-MM-DD) do horario, no fuso das arenas. */
export function diaDoHorario(horario: Date | string) {
  return new Date(horario).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

/** Dias em que a etapa tem categoria, em ordem; categoria sem horario conta no dia de inicio do torneio. */
export function diasDaEtapa(horarios: (Date | string | null)[], dataInicio: string) {
  const dias = new Set(horarios.map((h) => (h ? diaDoHorario(h) : dataInicio)));
  return dias.size ? [...dias].sort() : [dataInicio];
}

/** Junta os dias: "30 e 31", "29 a 31" (seguidos) ou "28, 30 e 31". */
export function partesDosDias(dias: string[]): { dias: string[]; conectivos: string[] } {
  const seguidos = dias.every((d, i) => i === 0 || Date.parse(d) - Date.parse(dias[i - 1]) === 86_400_000);
  if (dias.length > 2 && seguidos) return { dias: [dias[0], dias[dias.length - 1]], conectivos: ["a"] };
  return { dias, conectivos: dias.slice(1).map((_, i) => (i === dias.length - 2 ? "e" : ",")) };
}

/** "31/01/2027", "30 e 31/01/2027", "31/01 e 01/02/2027". */
export function textoDias(dias: string[]) {
  const p = partesDosDias(dias);
  const ultimo = p.dias[p.dias.length - 1];
  return p.dias
    .map((d, i) => {
      const [ano, mes, dia] = d.split("-");
      const texto =
        i === p.dias.length - 1 || ano !== ultimo.slice(0, 4) ? `${dia}/${mes}/${ano}` : mes === ultimo.slice(5, 7) ? dia : `${dia}/${mes}`;
      return i === 0 ? texto : `${p.conectivos[i - 1] === "," ? "," : ` ${p.conectivos[i - 1]}`} ${texto}`;
    })
    .join("");
}

/** "2027-01-31" ou "2027-01" -> "Janeiro de 2027" (sem passar por fuso). */
export function mesAno(data: string) {
  const [ano, mes] = data.split("-").map(Number);
  const nome = new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${nome[0].toUpperCase()}${nome.slice(1)} de ${ano}`;
}

/** A arena ainda nao definiu a data: o torneio continua na data provisoria (ultimo dia do mes previsto). */
export function semDataDefinida(e: { dataProvisoria: string | null; dataInicio: string }) {
  return e.dataProvisoria !== null && e.dataProvisoria === e.dataInicio;
}

export function ultimoDiaDoMes(mes: string) {
  const [ano, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10);
}

/** Dias da etapa ou, sem data definida, so o mes: "Março de 2027, data a definir". */
export function textoQuando(e: { dias: string[]; semData: boolean }) {
  return e.semData ? `${mesAno(e.dias[0])}, data a definir` : textoDias(e.dias);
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
