// A tiny event bus shared by the practice modules (firmware simulator, desktop, interface mock, practice engine).
export function createBus() {
  const subs = new Map();
  return {
    on(type, cb) {
      if (!subs.has(type)) subs.set(type, new Set());
      subs.get(type).add(cb);
      return () => subs.get(type)?.delete(cb);
    },
    emit(type, data) {
      for (const key of [type, '*']) {
        const set = subs.get(key); if (!set) continue;
        for (const cb of [...set]) { try { cb(data, type); } catch (e) { console.error('[practice bus]', type, e); } }
      }
    },
    clear() { subs.clear(); },
  };
}
