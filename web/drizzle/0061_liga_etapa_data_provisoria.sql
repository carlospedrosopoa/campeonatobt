-- Etapa cuja data a arena ainda nao definiu: guarda o ultimo dia do mes previsto, igual ao data_inicio do torneio.
-- Enquanto as duas datas forem iguais, a pagina e os cards mostram so o mes; nulo = data definida.
ALTER TABLE "liga_etapas" ADD COLUMN IF NOT EXISTS "data_provisoria" date;
