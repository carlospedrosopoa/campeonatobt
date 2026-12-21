-- Repasse por etapa da liga: divisao do valor de cada inscricao paga (por atleta) e registro do repasse feito a arena sede.
ALTER TABLE "ligas" ADD COLUMN IF NOT EXISTS "repasse" json;
ALTER TABLE "liga_etapas" ADD COLUMN IF NOT EXISTS "repasse_feito_em" date;
ALTER TABLE "liga_etapas" ADD COLUMN IF NOT EXISTS "repasse_obs" text;
