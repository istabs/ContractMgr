// The workflow of a tender (tenders/workflow.py): its states, which may follow which, and its phases.
// @relation(TND-0003, scope=file)
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.CM = root.CM || {}).workflow = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  // state code -> [label, description, states that may follow it]
  var STATES = {
    lead: ['Lead', 'Backlog de ideias', ['go', 'cancelado']],
    go: ['Go', 'Decisão de contratar', ['start', 'cancelado']],
    start: ['Start', 'Requisitos, modelo de avaliação e simulador entregues', ['modelacao', 'ismn', 'cancelado']],
    modelacao: ['Modelação', 'Início dos trabalhos', ['ismn', 'preparacao', 'cancelado']],
    ismn: ['ISMN', 'Verificações e Informação de Serviço de Manifestação de Necessidade', ['preparacao', 'cancelado']],
    preparacao: ['Preparação', 'Preparação das peças de procedimento, cabimentação, informação de serviço de publicação de procedimento',
      ['tramitacao', 'cancelado']],
    tramitacao: ['Tramitação', 'Esclarecimentos, relatório preliminar, audiência prévia, relatório final, adjudicação',
      ['contrato', 'base', 'perdido']],
    contrato: ['Contrato', 'Habilitação, preparação do contrato, assinatura do contrato', ['sucesso', 'base', 'tdc', 'perdido']],
    tdc: ['TdC', 'Visto do Tribunal de Contas', ['base', 'perdido']],
    base: ['BASE', 'Nota de encomenda, publicação no portal Base', ['sucesso']],
    sucesso: ['Sucesso', 'Visto do TdC, handover para execução', []],
    cancelado: ['Cancelado', 'Projeto cancelado', []],
    perdido: ['Perdido', 'Projeto abortado', []]
  };
  var CLOSED = ['sucesso', 'cancelado', 'perdido'];
  var INITIAL_STATE = 'lead';

  // phase code -> label, in order
  var PHASES = { go: 'Go', start: 'Início', reqs: 'Requisitos', ismn: 'ISMN', prep: 'UMC', tramit: 'Tramitação', contr: 'Contrato',
    done: 'Vistos', handover: 'Execução' };

  // The phase whose real date is set when a tender leaves a state. States with no entry affect no phase.
  var STATE_PHASE = { go: 'go', start: 'start', modelacao: 'reqs', ismn: 'ismn', preparacao: 'prep', tramitacao: 'tramit',
    contrato: 'contr', tdc: 'done', base: 'done', sucesso: 'handover' };

  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  function label(state) { return own(STATES, state) ? STATES[state][0] : ''; }
  // @relation(TND-0003, scope=function)
  function next_states(state) { return own(STATES, state) ? STATES[state][2].slice() : []; }
  // @relation(TND-0003, scope=function)
  function can_move(current, next) { return next_states(current).indexOf(next) >= 0; }
  function is_closed(state) { return CLOSED.indexOf(state) >= 0; }
  // @relation(TND-0005, scope=function)
  function phase_left_by(state) { return own(STATE_PHASE, state) ? STATE_PHASE[state] : null; }

  return { STATES: STATES, CLOSED: CLOSED, INITIAL_STATE: INITIAL_STATE, PHASES: PHASES, STATE_PHASE: STATE_PHASE,
    label: label, next_states: next_states, can_move: can_move, is_closed: is_closed, phase_left_by: phase_left_by };
});
