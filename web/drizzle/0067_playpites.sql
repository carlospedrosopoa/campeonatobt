-- Playpites: palpites gratuitos nos jogos (sem dinheiro, sem ficha e sem premio). Ligado por torneio na mesa de controle.
ALTER TABLE "torneios" ADD COLUMN IF NOT EXISTS "playpites" boolean DEFAULT false NOT NULL;

-- Um palpite por atleta por jogo. Guarda as duas duplas: se o confronto mudar, o palpite deixa de valer.
CREATE TABLE IF NOT EXISTS "playpites" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "torneio_id" uuid NOT NULL REFERENCES "torneios"("id") ON DELETE CASCADE,
  "partida_id" uuid NOT NULL REFERENCES "partidas"("id") ON DELETE CASCADE,
  "usuario_id" uuid NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE,
  "equipe_vencedora_id" uuid NOT NULL REFERENCES "equipes"("id") ON DELETE CASCADE,
  "equipe_perdedora_id" uuid NOT NULL REFERENCES "equipes"("id") ON DELETE CASCADE,
  "placar_vencedora" integer,
  "placar_perdedora" integer,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  "atualizado_em" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "playpites_partida_usuario_unique" UNIQUE ("partida_id", "usuario_id")
);
CREATE INDEX IF NOT EXISTS "playpites_torneio_idx" ON "playpites" ("torneio_id");

-- Atletas que pediram para os seus jogos nao receberem palpites
CREATE TABLE IF NOT EXISTS "playpites_fora" (
  "usuario_id" uuid PRIMARY KEY NOT NULL REFERENCES "usuarios"("id") ON DELETE CASCADE,
  "criado_em" timestamp DEFAULT now() NOT NULL
);
