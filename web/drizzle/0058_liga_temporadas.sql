-- Liga (circuito de etapas): Liga -> Temporadas -> Etapas (cada etapa e um torneio).
-- A classificacao da temporada soma os pontos das etapas dela no ranking da liga.
-- Ranking de entrada pode contar as ultimas N etapas da categoria (janela_etapas) em vez de meses.

ALTER TABLE "rankings" ADD COLUMN IF NOT EXISTS "janela_etapas" integer;

CREATE TABLE IF NOT EXISTS "ligas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "nome" text NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "descricao" text,
  "logo_url" text,
  "ranking_id" uuid REFERENCES "rankings"("id") ON DELETE SET NULL,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  "atualizado_em" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "liga_temporadas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "liga_id" uuid NOT NULL REFERENCES "ligas"("id") ON DELETE CASCADE,
  "nome" text NOT NULL,
  "ordem" integer DEFAULT 0 NOT NULL,
  "criado_em" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "liga_temporadas_liga_nome_unq" UNIQUE ("liga_id", "nome")
);

-- um torneio e etapa de no maximo uma temporada
CREATE TABLE IF NOT EXISTS "liga_etapas" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "temporada_id" uuid NOT NULL REFERENCES "liga_temporadas"("id") ON DELETE CASCADE,
  "torneio_id" uuid NOT NULL UNIQUE REFERENCES "torneios"("id") ON DELETE CASCADE,
  "nivel" text,
  "criado_em" timestamp DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "liga_etapas_temporada_idx" ON "liga_etapas" ("temporada_id");
