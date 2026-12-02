// Catalog snapshots are replaced per package so reload and rollback are reversible.
const snapshots = new Map();

export function consumer(type) {
  return { async prepare(resources, { package: owner }) {
    const key = `${type}:${owner}`;
    const previous = snapshots.get(key);
    const entries = [];
    for (const resource of resources) {
      const value = await resource.handler();
      if (!value || typeof value !== 'object' || typeof value.id !== 'string' || !value.id.trim()) throw new TypeError(`Invalid ${type} declaration in ${owner}`);
      if (type === 'bot-context' && (typeof value.botId !== 'string' || !value.botId.trim())) throw new TypeError(`Missing botId in ${owner}`);
      if (entries.some(entry => entry.id === value.id)) throw new Error(`Duplicate ${type} ${value.id} in ${owner}`);
      entries.push({ ...value, package: owner });
    }
    const next = { entries };
    let published = false;
    return {
      commit() {
        for (const [otherKey, snapshot] of snapshots) {
          if (otherKey !== key && otherKey.startsWith(`${type}:`) && snapshot.entries.some(a => entries.some(b => a.id === b.id))) throw new Error(`Duplicate ${type} id`);
        }
        snapshots.set(key, next); published = true;
      },
      rollback() { if (published && snapshots.get(key) === next) { if (previous) snapshots.set(key, previous); else snapshots.delete(key); } },
      dispose() { if (snapshots.get(key) === next) snapshots.delete(key); },
    };
  } };
}

export function listResources(type) {
  return [...snapshots].filter(([key]) => key.startsWith(`${type}:`)).flatMap(([, value]) => value.entries);
}
