import * as Y from "yjs";
import { isDeepStrictEqual as equal } from "node:util";
import { randomInt } from "node:crypto";

function spliceText(text, before, after) {
  const a = Array.from(before),
    b = Array.from(after);
  let start = 0,
    end = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (
    end < Math.min(a.length, b.length) - start &&
    a.at(-1 - end) === b.at(-1 - end)
  )
    end++;
  const offset = a.slice(0, start).join("").length;
  text.delete(offset, a.slice(start, a.length - end).join("").length);
  text.insert(offset, b.slice(start, b.length - end).join(""));
}

// Fork the same Yjs baseline for both versions. Changed properties are
// individual registers, so moving an object and recoloring it commute.
export function mergeElement(base, current, incoming) {
  if (!current || !base || equal(base, current) || equal(current, incoming))
    return incoming;
  const seed = new Y.Doc();
  const map = seed.getMap("object");
  const strings = new Set(
    ["text", "originalText"].filter(
      (k) =>
        current.type === "text" &&
        [current, incoming, base].every((e) => typeof e[k] === "string"),
    ),
  );
  for (const [key, value] of Object.entries(base))
    map.set(key, strings.has(key) ? new Y.Text(value) : value);
  const snapshot = Y.encodeStateAsUpdate(seed);
  function branch(value) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, snapshot);
    const fields = doc.getMap("object");
    doc.transact(() => {
      for (const k of Object.keys(base))
        if (!Object.hasOwn(value, k)) fields.delete(k);
      for (const [k, v] of Object.entries(value))
        if (!equal(base[k], v)) {
          if (strings.has(k)) spliceText(fields.get(k), base[k], v);
          else fields.set(k, v);
        }
    });
    return doc;
  }
  const left = branch(current),
    right = branch(incoming);
  Y.applyUpdate(left, Y.encodeStateAsUpdate(right));
  const merged = left.getMap("object").toJSON();
  merged.version = Math.max(current.version, incoming.version) + 1;
  merged.versionNonce = randomInt(1, 2147483647);
  return merged;
}

// Compare and swap the scene, retrying if a concurrent commit won.
export async function saveScene(
  query,
  check,
  id,
  page,
  member,
  key,
  patch,
  base,
  valid,
) {
  const main = page === "main";
  const where = main ? "id=$1" : "board=$1 and id=$2";
  const table = main ? "km_boards" : "km_pages";
  for (let attempt = 0; attempt < 8; attempt++) {
    const [row] = await query(
      "select xmin::text as revision,(select jsonb_object_agg(k,scene->k) from unnest($" +
        (main ? 2 : 3) +
        "::text[]) as keys(k)) as scene from " +
        table +
        " where " +
        where,
      id,
      ...(main ? [] : [page]),
      Object.keys(patch),
    );
    check(row);
    const merged = Object.fromEntries(
      Object.entries(patch).map(([k, v]) => [
        k,
        mergeElement(base?.[k], row.scene[k], v),
      ]),
    );
    check(valid(merged), "Invalid merged object");
    const permission =
      "trashed_at is null and (owner=$3 or editor::text=$4 or exists(select 1 from km_direct where board=$1 and member=$3 and permission='editor'))";
    const sql = main
      ? "update km_boards set scene=scene||$2::jsonb,updated=now() where id=$1 and " +
        permission +
        " and xmin::text=$5 returning id"
      : "with saved as (update km_pages set scene=scene||$2::jsonb where board=$1 and id=$6 and xmin::text=$5 and exists(select 1 from km_boards where id=$1 and " +
        permission +
        ") returning board) update km_boards set updated=now() from saved where id=saved.board returning id";
    const rows = await query(
      sql,
      id,
      JSON.stringify(merged),
      member,
      key,
      row.revision,
      ...(main ? [] : [page]),
    );
    if (rows.length) return merged;
  }
  check(false, "Board busy. Retry saving.");
}
