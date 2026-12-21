-- Valor repassado a arena sede: se mais inscricoes forem pagas depois do repasse, o relatorio mostra o que ainda falta.
ALTER TABLE "liga_etapas" ADD COLUMN IF NOT EXISTS "repasse_valor" numeric(10, 2);
