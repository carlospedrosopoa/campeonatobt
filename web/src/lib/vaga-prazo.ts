/** Prazo da vaga: nenhuma cai entre 22h e 9h (Brasilia, UTC-3 fixo). */
const HORA_MS = 3_600_000;
const FUSO_MS = 3 * HORA_MS;
const INICIO = 22;
const FIM = 9;

export const PRAZOS_VAGA = [12, 24, 48, 72] as const;

const horaLocal = (d: Date) => new Date(d.getTime() - FUSO_MS).getUTCHours();

export function emSilencio(d: Date) {
  const h = horaLocal(d);
  return h >= INICIO || h < FIM;
}

/** `dias` 0 = no mesmo dia local; 1 = no dia seguinte. */
function noDia(d: Date, hora: number, dias: number) {
  const l = new Date(d.getTime() - FUSO_MS);
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() + dias, hora) + FUSO_MS);
}

export function prazoDaVaga(agora: Date, horas: number) {
  const fim = new Date(agora.getTime() + horas * HORA_MS);
  return emSilencio(fim) ? noDia(fim, FIM, horaLocal(fim) >= INICIO ? 1 : 0) : fim;
}

/** Um quarto do prazo antes (no maximo 6 h); se cair de madrugada, as 21h da vespera. Nulo se ja teria passado quando a vaga foi dada. */
export function momentoDoLembrete(prazo: Date, horas: number) {
  const m = new Date(prazo.getTime() - Math.min(6, horas / 4) * HORA_MS);
  const quando = emSilencio(m) ? noDia(m, INICIO - 1, horaLocal(m) >= INICIO ? 0 : -1) : m;
  return quando.getTime() > prazo.getTime() - (horas - 1) * HORA_MS ? quando : null;
}

export function textoDoPrazo(prazo: Date) {
  const f = (o: Intl.DateTimeFormatOptions) => prazo.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", ...o });
  return `${f({ weekday: "long" })}, ${f({ day: "2-digit", month: "2-digit" })}, às ${f({ hour: "2-digit", minute: "2-digit" })}`;
}
