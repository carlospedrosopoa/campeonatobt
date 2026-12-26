-- Acessos da pagina publica da liga: visitas e toques nos botoes. Sem dado pessoal: "visitante" e um codigo que muda todo dia.
CREATE TABLE IF NOT EXISTS "liga_acessos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "liga_id" uuid NOT NULL REFERENCES "ligas"("id") ON DELETE CASCADE,
  "etapa_id" uuid REFERENCES "liga_etapas"("id") ON DELETE SET NULL,
  "tipo" text NOT NULL,
  "visitante" text NOT NULL,
  "origem" text NOT NULL,
  "link" text,
  "celular" boolean NOT NULL,
  "criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "liga_acessos_liga_criado_idx" ON "liga_acessos" ("liga_id", "criado_em");
