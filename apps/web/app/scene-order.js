// JSON object keys and patch arrival order do not encode canvas stacking order.
export function orderScene(elements, fromStorage = true) {
  const ordered = [...elements];
  if (fromStorage) {
    ordered.sort((a, b) => {
      if (a.index == null) return b.index == null ? 0 : 1;
      if (b.index == null) return -1;
      return a.index < b.index ? -1 : a.index > b.index ? 1 : 0;
    });
  }
  const positions = new Map(ordered.map((e, i) => [e.id, i]));
  const moved = new Set();
  const after = new Map();
  for (const [i, shape] of ordered.entries()) {
    if (shape.type === "text") continue;
    for (const ref of shape.boundElements || []) {
      if (ref.type !== "text") continue;
      const j = positions.get(ref.id);
      if (j == null || j > i || moved.has(ref.id)) continue;
      const label = ordered[j];
      if (label.type !== "text") continue;
      moved.add(label.id);
      if (!after.has(shape.id)) after.set(shape.id, []);
      // Let Excalidraw allocate a fractional key between the new neighbors.
      after.get(shape.id).push({ ...label, index: null });
    }
  }
  if (!moved.size) return ordered;
  const result = [];
  for (const element of ordered) {
    if (!moved.has(element.id)) result.push(element);
    if (after.has(element.id)) result.push(...after.get(element.id));
  }
  return result;
}
