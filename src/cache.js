// Keeps the last few models built and frees the geometry of older ones. Materials and textures are
// shared between models, so they stay.
export function recent() {
  const kept = new Map();
  return (key, max, make) => {
    const model = kept.get(key) ?? make();
    kept.delete(key);
    kept.set(key, model);
    for (const [old, o] of kept) {
      if (kept.size <= max) break;
      kept.delete(old);
      o.traverse((m) => m.geometry?.dispose());
    }
    return model;
  };
}
