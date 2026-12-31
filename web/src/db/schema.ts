import { pgTable, serial, text, timestamp, boolean, uuid, integer, decimal, json, date, pgEnum, unique, index, type AnyPgColumn } from 'drizzle-orm/pg-core';

// Enums
export const perfilEnum = pgEnum('perfil_usuario', ['ADMIN', 'ORGANIZADOR', 'ATLETA']);
export const statusTorneioEnum = pgEnum('status_torneio', ['RASCUNHO', 'ABERTO', 'EM_ANDAMENTO', 'FINALIZADO', 'CANCELADO']);
export const statusPartidaEnum = pgEnum('status_partida', ['AGENDADA', 'EM_ANDAMENTO', 'FINALIZADA', 'WO', 'CANCELADA']);
export const faseTorneioEnum = pgEnum('fase_torneio', ['GRUPOS', 'OITAVAS', 'QUARTAS', 'SEMI', 'FINAL', 'TERCEIRO_LUGAR']);
export const statusInscricaoEnum = pgEnum('status_inscricao', ['PENDENTE', 'APROVADA', 'RECUSADA', 'FILA_ESPERA']);
export const generoCategoriaEnum = pgEnum('genero_categoria', ['MASCULINO', 'FEMININO', 'MISTO', 'LIVRE']);
export const statusPlacarSubmissaoEnum = pgEnum('status_placar_submissao', ['PENDENTE', 'CONFIRMADA', 'CANCELADA']);
export const statusPanelinhaEnum = pgEnum('status_panelinha', ['ATIVA', 'INATIVA']);
export const papelPanelinhaMembroEnum = pgEnum('papel_panelinha_membro', ['FUNDADOR', 'MEMBRO']);
export const statusPanelinhaMembroEnum = pgEnum('status_panelinha_membro', ['ATIVO', 'INATIVO', 'REMOVIDO']);
export const statusPanelinhaConviteEnum = pgEnum('status_panelinha_convite', ['PENDENTE', 'ACEITO', 'RECUSADO', 'CANCELADO', 'EXPIRADO']);
export const statusPanelinhaPlayEnum = pgEnum('status_panelinha_play', ['RASCUNHO', 'ABERTO', 'FINALIZADO', 'CANCELADO']);
export const formatoPanelinhaPlayEnum = pgEnum('formato_panelinha_play', ['SUPER4', 'CONFRONTO_LIVRE']);
export const statusPanelinhaPlayParticipanteEnum = pgEnum('status_panelinha_play_participante', ['ATIVO', 'REMOVIDO']);
export const statusPanelinhaPlayJogoEnum = pgEnum('status_panelinha_play_jogo', ['PENDENTE', 'REGISTRADO', 'CONFIRMADO', 'CANCELADO']);
export const statusPanelinhaTemporadaEnum = pgEnum('status_panelinha_temporada', ['ABERTA', 'ENCERRADA']);
export const statusComunicacaoWhatsappEnum = pgEnum('status_comunicacao_whatsapp', ['PENDENTE', 'ENVIADO', 'FALHA', 'SEM_TELEFONE', 'NAO_ENVIADO']);
export const statusConviteParceiroWhatsappEnum = pgEnum('status_convite_parceiro_whatsapp', ['PENDENTE', 'ENVIADO', 'FALHA', 'SEM_GZAPPY', 'SEM_WHATSAPP', 'CANCELADO']);
export const modeloTorneioEnum = pgEnum('modelo_torneio', ['NORMAL', 'SUPERCAMPEONATO']);
export const tipoCardInscricaoEnum = pgEnum('tipo_card_inscricao', ['TIPO_1', 'TIPO_2']);

// Tabelas

export const esportes = pgTable('esportes', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome').notNull(), // Ex: Beach Tennis, Padel
  slug: text('slug').notNull().unique(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

export const usuarios = pgTable('usuarios', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome').notNull(),
  email: text('email').notNull().unique(),
  senha: text('senha'), // Opcional se usar apenas Auth externo, mas bom ter campo
  perfil: perfilEnum('perfil').default('ATLETA').notNull(),
  playnaquadraAtletaId: text('playnaquadra_atleta_id').unique(),
  fotoUrl: text('foto_url'),
  telefone: text('telefone'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const panelinhas = pgTable('panelinhas', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome').notNull(),
  status: statusPanelinhaEnum('status').default('ATIVA').notNull(),
  timezone: text('timezone').default('America/Sao_Paulo').notNull(),
  fundadorId: uuid('fundador_id').references(() => usuarios.id).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const panelinhaTemporadas = pgTable('panelinha_temporadas', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  nome: text('nome').notNull(),
  inicioEm: timestamp('inicio_em').notNull(),
  fimEm: timestamp('fim_em'),
  status: statusPanelinhaTemporadaEnum('status').default('ABERTA').notNull(),
  timezone: text('timezone').default('America/Sao_Paulo').notNull(),
  campeaoAtletaId: uuid('campeao_atleta_id').references(() => usuarios.id),
  encerradaEm: timestamp('encerrada_em'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const panelinhaRankingJogos = pgTable('panelinha_ranking_jogos', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  temporadaId: uuid('temporada_id').references(() => panelinhaTemporadas.id, { onDelete: "cascade" }).notNull(),
  playId: uuid('play_id').references(() => panelinhaPlays.id, { onDelete: "cascade" }).notNull(),
  jogoId: uuid('jogo_id').references(() => panelinhaPlayJogos.id, { onDelete: "cascade" }).notNull(),
  atletaId: uuid('atleta_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  semanaKey: text('semana_key').notNull(),
  pontuacao: integer('pontuacao').default(0).notNull(),
  vitoria: boolean('vitoria').default(false).notNull(),
  vitoriaTieBreak: boolean('vitoria_tie_break').default(false).notNull(),
  derrotaTieBreak: boolean('derrota_tie_break').default(false).notNull(),
  gamesFeitos: integer('games_feitos').default(0).notNull(),
  gamesSofridos: integer('games_sofridos').default(0).notNull(),
  saldoGames: integer('saldo_games').default(0).notNull(),
  ocorreuEm: timestamp('ocorreu_em').notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.jogoId, t.atletaId),
}));

export const panelinhaRankingPlays = pgTable('panelinha_ranking_plays', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  temporadaId: uuid('temporada_id').references(() => panelinhaTemporadas.id, { onDelete: "cascade" }).notNull(),
  playId: uuid('play_id').references(() => panelinhaPlays.id, { onDelete: "cascade" }).notNull(),
  atletaId: uuid('atleta_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  semanaKey: text('semana_key').notNull(),
  pontuacao: decimal('pontuacao', { precision: 10, scale: 2 }).default('0').notNull(),
  jogos: integer('jogos').default(0).notNull(),
  vitorias: integer('vitorias').default(0).notNull(),
  saldoGames: integer('saldo_games').default(0).notNull(),
  primeiroJogoEm: timestamp('primeiro_jogo_em').notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.playId, t.atletaId),
}));

export const panelinhaRankingSemanas = pgTable('panelinha_ranking_semanas', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  temporadaId: uuid('temporada_id').references(() => panelinhaTemporadas.id, { onDelete: "cascade" }).notNull(),
  atletaId: uuid('atleta_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  semanaKey: text('semana_key').notNull(),
  pontuacaoSemana: decimal('pontuacao_semana', { precision: 10, scale: 2 }).default('0').notNull(),
  bestPlayId: uuid('best_play_id').references(() => panelinhaPlays.id),
  qtdPlaysSemana: integer('qtd_plays_semana').default(0).notNull(),
  vitoriasSemana: integer('vitorias_semana').default(0).notNull(),
  saldoGamesSemana: integer('saldo_games_semana').default(0).notNull(),
  primeiroPlayEm: timestamp('primeiro_play_em').notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.temporadaId, t.atletaId, t.semanaKey),
}));

export const panelinhaRankingTemporadas = pgTable('panelinha_ranking_temporadas', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  temporadaId: uuid('temporada_id').references(() => panelinhaTemporadas.id, { onDelete: "cascade" }).notNull(),
  atletaId: uuid('atleta_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  pontuacaoTotal: decimal('pontuacao_total', { precision: 10, scale: 2 }).default('0').notNull(),
  semanasPontuadas: integer('semanas_pontuadas').default(0).notNull(),
  qtdPlaysTotal: integer('qtd_plays_total').default(0).notNull(),
  vitoriasTotal: integer('vitorias_total').default(0).notNull(),
  saldoGamesTotal: integer('saldo_games_total').default(0).notNull(),
  primeiroPlayEm: timestamp('primeiro_play_em').notNull(),
  posicao: integer('posicao'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.temporadaId, t.atletaId),
}));

export const panelinhaMembros = pgTable('panelinha_membros', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  atletaId: uuid('atleta_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  papel: papelPanelinhaMembroEnum('papel').default('MEMBRO').notNull(),
  status: statusPanelinhaMembroEnum('status').default('ATIVO').notNull(),
  convidadoPorId: uuid('convidado_por_id').references(() => usuarios.id),
  entrouEm: timestamp('entrou_em').defaultNow().notNull(),
  saiuEm: timestamp('saiu_em'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.panelinhaId, t.atletaId),
}));

export const panelinhaConvites = pgTable('panelinha_convites', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  convidadoId: uuid('convidado_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  convidadoPorId: uuid('convidado_por_id').references(() => usuarios.id).notNull(),
  status: statusPanelinhaConviteEnum('status').default('PENDENTE').notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  respondidoEm: timestamp('respondido_em'),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const panelinhaPlays = pgTable('panelinha_plays', {
  id: uuid('id').defaultRandom().primaryKey(),
  panelinhaId: uuid('panelinha_id').references(() => panelinhas.id, { onDelete: "cascade" }).notNull(),
  organizadorId: uuid('organizador_id').references(() => usuarios.id).notNull(),
  agendamentoId: text('agendamento_id').notNull(),
  dataHorario: timestamp('data_horario').notNull(),
  quadra: text('quadra'),
  arenaNome: text('arena_nome'),
  status: statusPanelinhaPlayEnum('status').default('RASCUNHO').notNull(),
  formato: formatoPanelinhaPlayEnum('formato').notNull(),
  config: json('config').$type<Record<string, unknown> | null>(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const panelinhaPlayParticipantes = pgTable(
  'panelinha_play_participantes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    playId: uuid('play_id').references(() => panelinhaPlays.id, { onDelete: "cascade" }).notNull(),
    atletaId: uuid('atleta_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
    status: statusPanelinhaPlayParticipanteEnum('status').default('ATIVO').notNull(),
    entrouEm: timestamp('entrou_em').defaultNow().notNull(),
    saiuEm: timestamp('saiu_em'),
    criadoEm: timestamp('criado_em').defaultNow().notNull(),
    atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique().on(t.playId, t.atletaId),
  })
);

export const panelinhaPlayJogos = pgTable(
  'panelinha_play_jogos',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    playId: uuid('play_id').references(() => panelinhaPlays.id, { onDelete: "cascade" }).notNull(),
    ordem: integer('ordem').notNull(),
    duplaAAtleta1Id: uuid('dupla_a_atleta1_id').references(() => usuarios.id).notNull(),
    duplaAAtleta2Id: uuid('dupla_a_atleta2_id').references(() => usuarios.id).notNull(),
    duplaBAtleta1Id: uuid('dupla_b_atleta1_id').references(() => usuarios.id).notNull(),
    duplaBAtleta2Id: uuid('dupla_b_atleta2_id').references(() => usuarios.id).notNull(),
    status: statusPanelinhaPlayJogoEnum('status').default('PENDENTE').notNull(),
    detalhesPlacar: json('detalhes_placar').$type<any>(),
    registradoPorId: uuid('registrado_por_id').references(() => usuarios.id),
    registradoEm: timestamp('registrado_em'),
    criadoEm: timestamp('criado_em').defaultNow().notNull(),
    atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique().on(t.playId, t.ordem),
  })
);

export const superCampeonatoFormatoEnum = pgEnum('super_campeonato_formato', ['2_SET_SUPER_TIE', '1_SET']);

export const torneios = pgTable('torneios', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome').notNull(),
  slug: text('slug').notNull().unique(),
  descricao: text('descricao'),
  dataInicio: date('data_inicio').notNull(),
  dataFim: date('data_fim').notNull(),
  local: text('local').notNull(),
  status: statusTorneioEnum('status').default('RASCUNHO').notNull(),
  oculto: boolean('oculto').default(false).notNull(),
  inscricaoComIa: boolean('inscricao_com_ia').default(false).notNull(),
  modeloTorneio: modeloTorneioEnum('modelo_torneio'),
  superCampeonato: boolean('super_campeonato').default(false).notNull(),
  superCampeonatoFormato: superCampeonatoFormatoEnum('super_campeonato_formato').default('2_SET_SUPER_TIE'),
  cardApenasComFotos: boolean('card_apenas_com_fotos').default(false).notNull(),
  // atletas informam o placar pelo app e, so no super campeonato, tambem agendam o jogo
  capitaesGerenciamJogos: boolean('capitaes_gerenciam_jogos').default(false).notNull(),
  // operacao ao vivo: fila automatica, tela da quadra e telao com chamada por voz
  operacaoAoVivo: boolean('operacao_ao_vivo').default(false).notNull(),
  // demonstracao (atletas ficticios): mesmo oculto, as paginas publicas de ao vivo e painel de quadras abrem
  demo: boolean('demo').default(false).notNull(),
  // minutos de aquecimento padrao (mesa de controle da operacao ao vivo)
  aquecimentoMin: integer('aquecimento_min').default(5).notNull(),
  // chama sozinho o proximo jogo pronto quando a quadra libera (mesa de controle)
  chamadaAutomatica: boolean('chamada_automatica').default(false).notNull(),
  // avisa os atletas tambem pelo WhatsApp quando o jogo e chamado (o aviso no app sempre vai)
  whatsappChamada: boolean('whatsapp_chamada').default(true).notNull(),
  // Playpites: palpites gratuitos nos jogos pelo app; so funciona com a operacao ao vivo
  playpites: boolean('playpites').default(false).notNull(),
  toleranciaAtrasoMin: integer('tolerancia_atraso_min').default(15).notNull(),
  checkinModo: text('checkin_modo').$type<"QR" | "BOTAO" | "AMBOS">().default('AMBOS').notNull(),
  layoutCards: text('layout_cards').$type<"NOVO" | "CLASSICO">().default('CLASSICO').notNull(),
  quadrasAtivas: integer('quadras_ativas').default(0).notNull(),
  painelQuadrasReservas: json('painel_quadras_reservas').$type<
    {
      quadraNumero: number;
      categoriaId?: string | null;
      fase?: string | null;
      grupoId?: string | null;
      proximaPartidaId?: string | null;
    }[]
  >(),
  valorPrimeiraInscricao: decimal('valor_primeira_inscricao', { precision: 10, scale: 2 }),
  valorInscricaoAdicional: decimal('valor_inscricao_adicional', { precision: 10, scale: 2 }),
  pixChave: text('pix_chave'),
  pixNome: text('pix_nome'),
  pixCidade: text('pix_cidade'),
  // quem cobra as inscricoes: a arena sede (comanda dela) ou o Play Na Quadra (online); formas so valem no PLAY
  cobrancaPor: text('cobranca_por').$type<'ARENA' | 'PLAY'>().default('ARENA').notNull(),
  cobrancaFormas: text('cobranca_formas').$type<'PIX' | 'PIX_CARTAO'>().default('PIX').notNull(),
  // cobranca online: conta do organizador que recebe; nulo = conta do Play Na Quadra
  cobrancaContaId: uuid('cobranca_conta_id').references((): AnyPgColumn => contasRecebimento.id),
  // horas para um dos dois pagar e garantir a vaga (so com cobrancaPor PLAY); nulo = sem prazo
  vagaPrazoHoras: integer('vaga_prazo_horas'),
  camisetaOpcoes: json('camiseta_opcoes').$type<string[]>(),
  // arena sede (Point do Play na Quadra): a arena que ve o torneio e gera as comandas das inscricoes
  pointIdSede: text('point_id_sede'),
  esporteId: uuid('esporte_id').references(() => esportes.id),
  organizadorId: uuid('organizador_id').references(() => usuarios.id).notNull(),
  bannerUrl: text('banner_url'),
  logoUrl: text('logo_url'),
  templateUrl: text('template_url'),
  templateInscricaoUrl: text('template_inscricao_url'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const torneioAdministradores = pgTable('torneio_administradores', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'cascade' }).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.torneioId, t.usuarioId),
}));

export const categorias = pgTable('categorias', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  nome: text('nome').notNull(), // Ex: "Mista C", "Feminina PRO"
  slug: text('slug').notNull(),
  genero: generoCategoriaEnum('genero').notNull(),
  valorInscricao: decimal('valor_inscricao', { precision: 10, scale: 2 }).default('0'), // Valor por atleta
  vagasMaximas: integer('vagas_maximas'),
  dataHorario: timestamp('data_horario'),
  tipoCardInscricao: tipoCardInscricaoEnum('tipo_card_inscricao').default('TIPO_1').notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.torneioId, t.slug),
}));

export const categoriaConfiguracoes = pgTable('categoria_configuracoes', {
  id: uuid('id').defaultRandom().primaryKey(),
  categoriaId: uuid('categoria_id')
    .references(() => categorias.id)
    .notNull()
    .unique(),
  versao: integer('versao').default(1).notNull(),
  config: json('config').$type<Record<string, unknown>>().notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const equipes = pgTable('equipes', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome'), // Opcional, ex: "Os Invencíveis"
  torneioId: uuid('torneio_id').references(() => torneios.id), // Equipe pode ser específica de um torneio ou global (a decidir)
  capitaoUsuarioId: uuid('capitao_usuario_id').references(() => usuarios.id),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

// Tabela de ligação Equipe <-> Atletas (Muitos para Muitos)
export const equipeIntegrantes = pgTable('equipe_integrantes', {
  id: uuid('id').defaultRandom().primaryKey(),
  equipeId: uuid('equipe_id').references(() => equipes.id).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

export const inscricoes = pgTable('inscricoes', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  categoriaId: uuid('categoria_id').references(() => categorias.id).notNull(),
  equipeId: uuid('equipe_id').references(() => equipes.id).notNull(),
  status: statusInscricaoEnum('status').default('PENDENTE').notNull(),
  comprovanteUrl: text('comprovante_url'),
  dataInscricao: timestamp('data_inscricao').defaultNow().notNull(),
  // vaga com prazo (regras em services/vagas.service.ts)
  vagaPrazo: timestamp('vaga_prazo', { withTimezone: true }),
  vagaLembreteEm: timestamp('vaga_lembrete_em', { withTimezone: true }),
  vagaPerdidaEm: timestamp('vaga_perdida_em', { withTimezone: true }),
  filaEm: timestamp('fila_em', { withTimezone: true }),
});

export const inscricaoPagamentos = pgTable('inscricao_pagamentos', {
  id: uuid('id').defaultRandom().primaryKey(),
  inscricaoId: uuid('inscricao_id').references(() => inscricoes.id, { onDelete: "cascade" }).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
  status: text('status').default('PENDENTE').notNull(),
  valorDevido: decimal('valor_devido', { precision: 10, scale: 2 }),
  pago: boolean('pago').default(false).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique().on(t.inscricaoId, t.usuarioId),
}));

// Pagamento online de inscricoes pelo hub (Mercado Pago); registro de dinheiro, nao some com o torneio
// conta do Mercado Pago do organizador (services/contas-recebimento.service.ts); segredos criptografados
export const contasRecebimento = pgTable('contas_recebimento', {
  id: uuid('id').defaultRandom().primaryKey(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }).notNull().unique(),
  mpContaId: text('mp_conta_id'),
  mpApelido: text('mp_apelido'),
  publicKey: text('public_key'),
  tokenEnc: text('token_enc'),
  webhookSecretEnc: text('webhook_secret_enc'),
  criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).defaultNow().notNull(),
});

export const cobrancasOnline = pgTable('cobrancas_online', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'set null' }),
  pagadorUsuarioId: uuid('pagador_usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  descricao: text('descricao').notNull(),
  transacaoId: text('transacao_id').unique(),
  metodo: text('metodo').$type<'PIX' | 'CARTAO'>().notNull(),
  // INCERTA: o hub nao respondeu e nao se sabe se cobrou
  status: text('status').$type<'PENDENTE' | 'PAGA' | 'CANCELADA' | 'DEVOLVIDA' | 'INCERTA'>().default('PENDENTE').notNull(),
  valor: decimal('valor', { precision: 10, scale: 2 }).notNull(),
  taxa: decimal('taxa', { precision: 10, scale: 2 }),
  pixCopiaCola: text('pix_copia_cola'),
  expiraEm: timestamp('expira_em', { withTimezone: true }),
  pagoEm: timestamp('pago_em', { withTimezone: true }),
  criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true }).defaultNow().notNull(),
});

export const cobrancaOnlineItens = pgTable('cobranca_online_itens', {
  id: uuid('id').defaultRandom().primaryKey(),
  cobrancaId: uuid('cobranca_id').references(() => cobrancasOnline.id, { onDelete: 'cascade' }).notNull(),
  inscricaoId: uuid('inscricao_id').references(() => inscricoes.id, { onDelete: 'set null' }),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  atletaNome: text('atleta_nome').notNull(),
  valor: decimal('valor', { precision: 10, scale: 2 }).notNull(),
  // dinheiro recebido que nao quitou inscricao: ja estava paga, ou a inscricao saiu / trocou de atleta
  problema: text('problema').$type<'DUPLICADO' | 'SEM_INSCRICAO' | 'SEM_VAGA'>(),
});

export const torneioAtletaPrefs = pgTable(
  'torneio_atleta_prefs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: "cascade" }).notNull(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
    camisetaOpcao: text('camiseta_opcao'),
    camisetaEntregueEm: timestamp('camiseta_entregue_em'),
    criadoEm: timestamp('criado_em').defaultNow().notNull(),
    atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique().on(t.torneioId, t.usuarioId),
  })
);

export const torneioComunicacoes = pgTable('torneio_comunicacoes', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: "cascade" }).notNull(),
  categoriaId: uuid('categoria_id').references(() => categorias.id, { onDelete: "set null" }),
  criadoPorId: uuid('criado_por_id').references(() => usuarios.id).notNull(),
  titulo: text('titulo'),
  mensagem: text('mensagem').notNull(),
  enviarWhatsapp: boolean('enviar_whatsapp').default(true).notNull(),
  publicarNoApp: boolean('publicar_no_app').default(true).notNull(),
  totalDestinatarios: integer('total_destinatarios').default(0).notNull(),
  totalWhatsappEnviados: integer('total_whatsapp_enviados').default(0).notNull(),
  totalWhatsappFalhas: integer('total_whatsapp_falhas').default(0).notNull(),
  totalWhatsappSemTelefone: integer('total_whatsapp_sem_telefone').default(0).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const torneioComunicacaoDestinatarios = pgTable(
  'torneio_comunicacao_destinatarios',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    comunicacaoId: uuid('comunicacao_id').references(() => torneioComunicacoes.id, { onDelete: "cascade" }).notNull(),
    torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: "cascade" }).notNull(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: "cascade" }).notNull(),
    telefone: text('telefone'),
    whatsappStatus: statusComunicacaoWhatsappEnum('whatsapp_status').default('PENDENTE').notNull(),
    whatsappEnviadoEm: timestamp('whatsapp_enviado_em'),
    whatsappErro: text('whatsapp_erro'),
    lidaEm: timestamp('lida_em'),
    criadoEm: timestamp('criado_em').defaultNow().notNull(),
    atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
  },
  (t) => ({
    unq: unique().on(t.comunicacaoId, t.usuarioId),
  })
);

export const grupos = pgTable('grupos', {
  id: uuid('id').defaultRandom().primaryKey(),
  categoriaId: uuid('categoria_id').references(() => categorias.id).notNull(),
  nome: text('nome').notNull(), // "Grupo A", "Grupo B"
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

export const grupoEquipes = pgTable('grupo_equipes', {
  id: uuid('id').defaultRandom().primaryKey(),
  grupoId: uuid('grupo_id').references(() => grupos.id).notNull(),
  equipeId: uuid('equipe_id').references(() => equipes.id).notNull(),
  pontos: integer('pontos').default(0),
  jogosJogados: integer('jogos_jogados').default(0),
  jogosVencidos: integer('jogos_vencidos').default(0),
  jogosPerdidos: integer('jogos_perdidos').default(0),
  saldoGames: integer('saldo_games').default(0),
  cabecaChave: boolean('cabeca_chave').default(false),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

export const rodadas = pgTable('rodadas', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  categoriaId: uuid('categoria_id').references(() => categorias.id), // Opcional, pode ser rodada global ou por categoria
  nome: text('nome').notNull(), // Ex: "Rodada 1", "Quartas de Final"
  numero: integer('numero'), // 1, 2, 3...
  dataInicio: timestamp('data_inicio'),
  dataFim: timestamp('data_fim'),
  dataLimite: timestamp('data_limite'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

export const arenas = pgTable('arenas', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  pointId: text('point_id'),
  nome: text('nome').notNull(),
  logoUrl: text('logo_url'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
}, (t) => ({
  unqPointTorneio: unique().on(t.torneioId, t.pointId),
}));

export const partidas = pgTable('partidas', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  categoriaId: uuid('categoria_id').references(() => categorias.id).notNull(),
  rodadaId: uuid('rodada_id').references(() => rodadas.id),
  grupoId: uuid('grupo_id').references(() => grupos.id), // Null se for mata-mata
  arenaId: uuid('arena_id').references(() => arenas.id),
  equipeAId: uuid('equipe_a_id').references(() => equipes.id).notNull(),
  equipeBId: uuid('equipe_b_id').references(() => equipes.id).notNull(),
  vencedorId: uuid('vencedor_id').references(() => equipes.id),
  
  placarA: integer('placar_a').default(0), // Sets vencidos
  placarB: integer('placar_b').default(0), // Sets vencidos
  
  // Detalhes do placar em JSON: [{set: 1, a: 6, b: 2}, {set: 2, a: 6, b: 4}]
  detalhesPlacar: json('detalhes_placar').$type<{ set: number; a: number; b: number; tiebreak?: boolean; tbA?: number; tbB?: number }[]>(),
  
  status: statusPartidaEnum('status').default('AGENDADA').notNull(),
  fase: faseTorneioEnum('fase').default('GRUPOS').notNull(),
  
  quadra: text('quadra'),
  dataHorario: timestamp('data_horario'),
  dataLimite: timestamp('data_limite'),
  chamadoEm: timestamp('chamado_em'),
  // minutos de aquecimento informados no "Comecou" (o jogo vale a partir de iniciadoEm + aquecimento)
  aquecimentoMin: integer('aquecimento_min'),
  // Americano: jogo extra para nao deixar quadra parada; nao conta para o ranking de ninguem
  amistoso: boolean('amistoso').default(false).notNull(),
  // "Pular" da mesa de controle: o jogo fica fora das sugestoes ate este horario
  adiadoAte: timestamp('adiado_ate'),
  // mata-mata: posicao do jogo na fase (1 = primeiro jogo da chave). Com ela os jogos sao liberados fora de ordem
  // e o avanco segue a chave: jogos 1 e 2 formam o jogo 1 da fase seguinte. Null nos jogos antigos (vale o criado_em).
  posicaoChave: integer('posicao_chave'),
  iniciadoEm: timestamp('iniciado_em'),
  finalizadoEm: timestamp('finalizado_em'),
  observacoes: text('observacoes'),
  fotoUrl: text('foto_url'),
  transmissaoUrl: text('transmissao_url'),
  
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const gzappyConfig = pgTable('gzappy_config', {
  id: uuid('id').defaultRandom().primaryKey(),
  ativo: boolean('ativo').default(false).notNull(),
  apiKey: text('api_key'),
  instanceId: text('instance_id'),
  whatsappArbitragem: text('whatsapp_arbitragem'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const placarSubmissoes = pgTable('placar_submissoes', {
  id: uuid('id').defaultRandom().primaryKey(),
  partidaId: uuid('partida_id').references(() => partidas.id).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id).notNull(),
  status: statusPlacarSubmissaoEnum('status').default('PENDENTE').notNull(),
  detalhesPlacar: json('detalhes_placar')
    .$type<{ set: number; a: number; b: number; tiebreak?: boolean; tbA?: number; tbB?: number }[]>()
    .notNull(),
  placarA: integer('placar_a').notNull(),
  placarB: integer('placar_b').notNull(),
  vencedorId: uuid('vencedor_id').references(() => equipes.id),
  tokenHash: text('token_hash').notNull(),
  tokenExpiraEm: timestamp('token_expira_em'),
  confirmadoEm: timestamp('confirmado_em'),
  confirmadoPorUsuarioId: uuid('confirmado_por_usuario_id').references(() => usuarios.id),
  canceladoEm: timestamp('cancelado_em'),
  canceladoMotivo: text('cancelado_motivo'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const patrocinadores = pgTable('patrocinadores', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  nome: text('nome').notNull(),
  logoUrl: text('logo_url'),
  siteUrl: text('site_url'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

export const apoiadores = pgTable('apoiadores', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  nome: text('nome').notNull(),
  logoUrl: text('logo_url'),
  instagram: text('instagram'),
  slogan: text('slogan'),
  endereco: text('endereco'),
  latitude: text('latitude'),
  longitude: text('longitude'),
  siteUrl: text('site_url'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const parceiroConvitesWhatsapp = pgTable('parceiro_convites_whatsapp', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id).notNull(),
  categoriaId: uuid('categoria_id').references(() => categorias.id).notNull(),
  atletaConvidanteId: uuid('atleta_convidante_id').references(() => usuarios.id).notNull(),
  parceiroNome: text('parceiro_nome').notNull(),
  parceiroWhatsappBruto: text('parceiro_whatsapp_bruto').notNull(),
  parceiroWhatsappNormalizado: text('parceiro_whatsapp_normalizado').notNull(),
  whatsappStatus: statusConviteParceiroWhatsappEnum('whatsapp_status').default('PENDENTE').notNull(),
  mensagemEnviadaText: text('mensagem_enviada_text'),
  linkCriarPerfilUsado: text('link_criar_perfil_usado'),
  whatsappEnviadoEm: timestamp('whatsapp_enviado_em'),
  whatsappErro: text('whatsapp_erro'),
  gzappyResponseJsonb: json('gzappy_response_jsonb'),
  reenvioCount: integer('reenvio_count').default(0).notNull(),
  ultimoReenvioEm: timestamp('ultimo_reenvio_em'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});


// Confirmacao de presenca: um registro por atleta por dia de torneio
export const presencas = pgTable('presencas', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'cascade' }).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id).notNull(),
  data: date('data').notNull(),
  status: text('status').$type<"PRESENTE" | "AUSENTE">().default('PRESENTE').notNull(),
  origem: text('origem').$type<"QR" | "APP" | "PARCEIRO" | "ARBITRO" | "ADMIN" | "WHATSAPP">().notNull(),
  registradoPor: uuid('registrado_por').references(() => usuarios.id),
  registradoEm: timestamp('registrado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique('presencas_torneio_usuario_data_unique').on(t.torneioId, t.usuarioId, t.data),
}));

// Smart Torneio: torneio privado criado pelo atleta no app, pago por Pix e autorizado pelo Play na Quadra
export const smartTorneios = pgTable('smart_torneios', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'cascade' }).notNull().unique(),
  categoriaId: uuid('categoria_id').references(() => categorias.id, { onDelete: 'set null' }),
  criadorUsuarioId: uuid('criador_usuario_id').references(() => usuarios.id).notNull(),
  codigo: text('codigo').notNull().unique(),
  status: text('status').$type<"AGUARDANDO_PAGAMENTO" | "AGUARDANDO_APROVACAO" | "APROVADO" | "RECUSADO">().default('AGUARDANDO_PAGAMENTO').notNull(),
  quantidadeAtletas: integer('quantidade_atletas').notNull(),
  valor: decimal('valor', { precision: 10, scale: 2 }).notNull(),
  pixCopiaCola: text('pix_copia_cola'),
  pagamentoInformadoEm: timestamp('pagamento_informado_em'),
  aprovadoEm: timestamp('aprovado_em'),
  aprovadoPorId: uuid('aprovado_por_id').references(() => usuarios.id),
  motivoRecusa: text('motivo_recusa'),
  // torneio de teste: sem comunicacoes (app e WhatsApp) e pode ser excluido mesmo com jogos
  teste: boolean('teste').default(false).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const smartTorneioConfig = pgTable('smart_torneio_config', {
  id: integer('id').primaryKey().default(1),
  valorPorAtleta: decimal('valor_por_atleta', { precision: 10, scale: 2 }).default('5').notNull(),
  valorMinimo: decimal('valor_minimo', { precision: 10, scale: 2 }).default('40').notNull(),
  pixChave: text('pix_chave'),
  pixNome: text('pix_nome'),
  pixCidade: text('pix_cidade'),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

// Ranking (ex.: Liga Master) com categorias. Cada categoria tem classificacao propria:
// permanente = soma de todos os lancamentos; entrada = soma dos lancamentos dos ultimos janelaMeses
export const rankings = pgTable('rankings', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome').notNull(),
  descricao: text('descricao'),
  janelaMeses: integer('janela_meses').default(12).notNull(),
  // preenchido: a entrada conta as ultimas N etapas (torneios lancados) de cada categoria, em vez de meses
  janelaEtapas: integer('janela_etapas'),
  imagemUrl: text('imagem_url'),
  // pontos por faixa de colocacao nos torneios (null = ranking sem pontuacao automatica)
  pontosColocacao: json('pontos_colocacao').$type<Partial<Record<FaixaColocacao, number>>>(),
  criadoPorId: uuid('criado_por_id').references(() => usuarios.id),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

// faixa de colocacao final numa categoria de grupos + mata-mata (quem caiu na semi = SEMI etc.)
export type FaixaColocacao = "CAMPEAO" | "VICE" | "SEMI" | "QUARTAS" | "OITAVAS" | "GRUPOS";

export const rankingCategorias = pgTable('ranking_categorias', {
  id: uuid('id').defaultRandom().primaryKey(),
  rankingId: uuid('ranking_id').references(() => rankings.id, { onDelete: 'cascade' }).notNull(),
  nome: text('nome').notNull(),
  genero: text('genero').$type<"MASCULINO" | "FEMININO" | "MISTO" | "LIVRE">(),
  ordem: integer('ordem').default(0).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique('ranking_categorias_ranking_nome_unq').on(t.rankingId, t.nome),
}));

// atleta participa por categoria; ao subir de categoria comeca do zero na nova
export const rankingAtletas = pgTable('ranking_atletas', {
  id: uuid('id').defaultRandom().primaryKey(),
  rankingId: uuid('ranking_id').references(() => rankings.id, { onDelete: 'cascade' }).notNull(),
  categoriaId: uuid('categoria_id').references(() => rankingCategorias.id, { onDelete: 'cascade' }).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique('ranking_atletas_categoria_usuario_unq').on(t.categoriaId, t.usuarioId),
}));

export const rankingLancamentos = pgTable('ranking_lancamentos', {
  id: uuid('id').defaultRandom().primaryKey(),
  rankingId: uuid('ranking_id').references(() => rankings.id, { onDelete: 'cascade' }).notNull(),
  categoriaId: uuid('categoria_id').references(() => rankingCategorias.id, { onDelete: 'cascade' }).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id).notNull(),
  // INICIAL: pontuacao de entrada; MANUAL: ajuste do gestor; TORNEIO: gerado pela colocacao num torneio
  tipo: text('tipo').$type<"INICIAL" | "MANUAL" | "TORNEIO">().default('MANUAL').notNull(),
  pontos: integer('pontos').notNull(),
  // dia que vale o ponto (dia do torneio); decide se ainda conta no ranking de entrada
  dataReferencia: date('data_referencia').defaultNow().notNull(),
  observacao: text('observacao'),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'set null' }),
  // TORNEIO: categoria do torneio que gerou o ponto (relancar substitui os pontos dela) e a faixa alcancada
  torneioCategoriaId: uuid('torneio_categoria_id').references(() => categorias.id, { onDelete: 'set null' }),
  colocacao: text('colocacao').$type<FaixaColocacao>(),
  criadoPorId: uuid('criado_por_id').references(() => usuarios.id),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

// Liga (circuito): temporadas com etapas; cada etapa e um torneio. A pontuacao fica no ranking da liga,
// e a classificacao de uma temporada soma so os pontos das etapas dela.
export type RepasseLiga = { arena: number; operacao: number; plataforma: number };

export const ligas = pgTable('ligas', {
  id: uuid('id').defaultRandom().primaryKey(),
  nome: text('nome').notNull(),
  slug: text('slug').notNull().unique(),
  descricao: text('descricao'),
  logoUrl: text('logo_url'),
  rankingId: uuid('ranking_id').references(() => rankings.id, { onDelete: 'set null' }),
  // divisao de cada inscricao paga (R$ por atleta): arena sede, operacao/trofeus e plataforma
  repasse: json('repasse').$type<RepasseLiga>(),
  // pagina publica aberta mesmo sem etapa publicada (divulgacao antes das inscricoes)
  publicada: boolean('publicada').default(false).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
});

export const ligaTemporadas = pgTable('liga_temporadas', {
  id: uuid('id').defaultRandom().primaryKey(),
  ligaId: uuid('liga_id').references(() => ligas.id, { onDelete: 'cascade' }).notNull(),
  nome: text('nome').notNull(),
  ordem: integer('ordem').default(0).notNull(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique('liga_temporadas_liga_nome_unq').on(t.ligaId, t.nome),
}));

// nivel: divisao da etapa (ex.: "D", "C"); a arena sede e a data vem do torneio
export const ligaEtapas = pgTable('liga_etapas', {
  id: uuid('id').defaultRandom().primaryKey(),
  temporadaId: uuid('temporada_id').references(() => ligaTemporadas.id, { onDelete: 'cascade' }).notNull(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'cascade' }).notNull().unique(),
  nivel: text('nivel'),
  // data ainda nao definida pela arena: ultimo dia do mes previsto; vale enquanto for igual ao dataInicio do torneio
  dataProvisoria: date('data_provisoria'),
  // repasse a arena sede ja feito (data e total repassado) e observacao (ex.: comprovante, ajuste)
  repasseFeitoEm: date('repasse_feito_em'),
  repasseValor: decimal('repasse_valor', { precision: 10, scale: 2 }),
  repasseObs: text('repasse_obs'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});

// acessos da pagina publica (services/liga-acessos.service.ts); visitante: codigo que muda todo dia, sem dado pessoal
export const ligaAcessos = pgTable('liga_acessos', {
  id: uuid('id').defaultRandom().primaryKey(),
  ligaId: uuid('liga_id').references(() => ligas.id, { onDelete: 'cascade' }).notNull(),
  etapaId: uuid('etapa_id').references(() => ligaEtapas.id, { onDelete: 'set null' }),
  tipo: text('tipo').$type<'VISITA' | 'INSCREVER' | 'DETALHES'>().notNull(),
  visitante: text('visitante').notNull(),
  origem: text('origem').notNull(),
  link: text('link'),
  celular: boolean('celular').notNull(),
  criadoEm: timestamp('criado_em', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  porLiga: index('liga_acessos_liga_criado_idx').on(t.ligaId, t.criadoEm),
}));

// Playpites (services/playpites.service.ts): um palpite por atleta por jogo; os pontos nao sao guardados, saem do resultado
export const playpites = pgTable('playpites', {
  id: uuid('id').defaultRandom().primaryKey(),
  torneioId: uuid('torneio_id').references(() => torneios.id, { onDelete: 'cascade' }).notNull(),
  partidaId: uuid('partida_id').references(() => partidas.id, { onDelete: 'cascade' }).notNull(),
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }).notNull(),
  equipeVencedoraId: uuid('equipe_vencedora_id').references(() => equipes.id, { onDelete: 'cascade' }).notNull(),
  equipePerdedoraId: uuid('equipe_perdedora_id').references(() => equipes.id, { onDelete: 'cascade' }).notNull(),
  // games no jogo de 1 set, sets nos demais; nulo = palpitou so o vencedor
  placarVencedora: integer('placar_vencedora'),
  placarPerdedora: integer('placar_perdedora'),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
  atualizadoEm: timestamp('atualizado_em').defaultNow().notNull(),
}, (t) => ({
  unq: unique('playpites_partida_usuario_unique').on(t.partidaId, t.usuarioId),
  porTorneio: index('playpites_torneio_idx').on(t.torneioId),
}));

// atletas que pediram para os seus jogos nao receberem palpites
export const playpitesFora = pgTable('playpites_fora', {
  usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }).primaryKey(),
  criadoEm: timestamp('criado_em').defaultNow().notNull(),
});
