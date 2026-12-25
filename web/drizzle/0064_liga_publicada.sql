-- Pagina publica da liga aberta para divulgacao, mesmo com todas as etapas em rascunho (sem abrir inscricoes).
ALTER TABLE "ligas" ADD COLUMN IF NOT EXISTS "publicada" boolean DEFAULT false NOT NULL;
