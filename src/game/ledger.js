/**
 * Registro persistente da partida. Fica fora do histórico: um rewind não devolve
 * um coração já coletado nem a carga gasta para recuperar a vida.
 */
export function createLedger(config) {
  return {
    charges: config.startCharges,
    collected: new Map(),
    consumed: [],
    fullNoticeSent: new Set(),
    log: []
  };
}

/** Devolve 'coletado', 'ja-coletado' ou 'cheio'. Um coração cheio continua no percurso. */
export function collectHeart(ledger, heartId, config, time) {
  if (ledger.collected.has(heartId)) return 'ja-coletado';
  if (ledger.charges >= config.maxCharges) return 'cheio';
  ledger.collected.set(heartId, { time });
  ledger.charges = Math.min(config.maxCharges, ledger.charges + config.chargesPerHeart);
  ledger.log.push({ type: 'coracao', id: heartId, time, charges: ledger.charges });
  return 'coletado';
}

export function consumeCharge(ledger, details) {
  if (ledger.charges <= 0) return null;
  ledger.charges -= 1;
  const entry = { serial: ledger.consumed.length + 1, ...details, chargesLeft: ledger.charges };
  ledger.consumed.push(entry);
  ledger.log.push({ type: 'rewind', ...entry });
  return entry;
}
