-- Reserva de vaga com prazo para pagar e lista de espera automatica (so com a cobranca online do Play Na Quadra).
-- vaga_prazo_horas: nulo = desligado (como sempre foi).
ALTER TABLE "torneios" ADD COLUMN IF NOT EXISTS "vaga_prazo_horas" integer;

-- vaga_prazo: ate quando a dupla segura a vaga sem pagar (nulo = sem prazo)
ALTER TABLE "inscricoes" ADD COLUMN IF NOT EXISTS "vaga_prazo" timestamp with time zone;
-- lembrete ja enviado
ALTER TABLE "inscricoes" ADD COLUMN IF NOT EXISTS "vaga_lembrete_em" timestamp with time zone;
-- perdeu a vaga por nao pagar no prazo (status RECUSADA)
ALTER TABLE "inscricoes" ADD COLUMN IF NOT EXISTS "vaga_perdida_em" timestamp with time zone;
-- ordem na lista de espera
ALTER TABLE "inscricoes" ADD COLUMN IF NOT EXISTS "fila_em" timestamp with time zone;
