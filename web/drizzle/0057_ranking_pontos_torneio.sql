-- Rankings fase 2: pontos por colocacao nos torneios.
-- Tabela de pontos do ranking por faixa de colocacao: {"CAMPEAO":100,"VICE":70,"SEMI":50,"QUARTAS":30,"OITAVAS":20,"GRUPOS":15}
ALTER TABLE "rankings" ADD COLUMN IF NOT EXISTS "pontos_colocacao" json;

-- lancamento TORNEIO: categoria do torneio que gerou o ponto (relancar substitui os pontos dela) e a faixa alcancada
ALTER TABLE "ranking_lancamentos" ADD COLUMN IF NOT EXISTS "torneio_categoria_id" uuid REFERENCES "categorias"("id") ON DELETE SET NULL;
ALTER TABLE "ranking_lancamentos" ADD COLUMN IF NOT EXISTS "colocacao" text;
CREATE INDEX IF NOT EXISTS "ranking_lancamentos_torneio_categoria_idx" ON "ranking_lancamentos" ("torneio_categoria_id") WHERE "torneio_categoria_id" IS NOT NULL;
