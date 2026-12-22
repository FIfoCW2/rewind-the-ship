/** Estados em ordem cronológica; os mais antigos saem quando a capacidade estoura. */
export function createHistory(capacity) {
  const items = [];
  return {
    items,
    capacity,
    get length() {
      return items.length;
    },
    push(snapshot) {
      items.push(snapshot);
      const extra = items.length - this.capacity;
      if (extra > 0) items.splice(0, extra);
    },
    last() {
      return items[items.length - 1] || null;
    },
    /** Descarta o futuro abandonado depois de `index`. */
    truncate(index) {
      items.length = Math.min(items.length, Math.max(0, index + 1));
    },
    clear() {
      items.length = 0;
    }
  };
}

/**
 * Índice do estado de retorno: o seguro mais próximo de `impacto − backSeconds`,
 * pelo menos `minBackSeconds` antes do impacto. Sem histórico suficiente, o primeiro seguro.
 */
export function findRewindTarget(history, impactTime, { backSeconds, minBackSeconds, isSafe }) {
  const items = history.items;
  const preferred = impactTime - backSeconds;
  const latest = impactTime - minBackSeconds;
  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.time > latest + 1e-9) break;
    const gap = Math.abs(item.time - preferred);
    if (gap < bestGap && isSafe(item)) {
      best = i;
      bestGap = gap;
    }
  }
  if (best >= 0) return best;
  for (let i = 0; i < items.length; i++) {
    if (isSafe(items[i])) return i;
  }
  return 0;
}
