import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { equipeIntegrantes, partidas, torneios } from "@/db/schema";

/**
 * Informar/confirmar placar pelo app so vale na competicao com a flag `capitaesGerenciamJogos` ligada;
 * agendar (data, hora e arena), so se alem disso ela for super campeonato: nos outros torneios a
 * organizacao monta a programacao. Devolve a resposta 403 quando o recurso esta desligado.
 */
export async function bloqueioRecursoCapitaes(partidaId: string, recurso: "PLACAR" | "AGENDAMENTO"): Promise<NextResponse | null> {
  const [row] = await db
    .select({ habilitado: torneios.capitaesGerenciamJogos, superCampeonato: torneios.superCampeonato })
    .from(partidas)
    .innerJoin(torneios, eq(torneios.id, partidas.torneioId))
    .where(eq(partidas.id, partidaId))
    .limit(1);
  if (!row) return null;
  if (row.habilitado && (recurso === "PLACAR" || row.superCampeonato)) return null;
  if (row.habilitado) {
    return NextResponse.json(
      { error: "Nesta competição a data e o horário dos jogos são definidos pela organização.", code: "RECURSO_CAPITAES_DESATIVADO" },
      { status: 403 }
    );
  }
  return NextResponse.json(
    { error: "Nesta competição o agendamento e o placar são feitos pela organização.", code: "RECURSO_CAPITAES_DESATIVADO" },
    { status: 403 }
  );
}

/**
 * Placar informado pelo atleta precisa da confirmacao da dupla adversaria?
 * Desligado por enquanto: quem informa (qualquer atleta das duas duplas) ja grava o resultado oficial.
 */
export const PLACAR_EXIGE_CONFIRMACAO = false;

/** Dupla (equipe) do jogo em que o atleta esta, ou null se ele nao joga essa partida. */
export async function equipeDoAtletaNaPartida(usuarioId: string, equipeIds: string[]): Promise<string | null> {
  const [row] = await db
    .select({ equipeId: equipeIntegrantes.equipeId })
    .from(equipeIntegrantes)
    .where(and(eq(equipeIntegrantes.usuarioId, usuarioId), inArray(equipeIntegrantes.equipeId, equipeIds)))
    .limit(1);
  return row?.equipeId ?? null;
}
