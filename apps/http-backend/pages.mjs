import { randomUUID } from "node:crypto";

export async function contents(query, id) {
  return query(
    `select id,title,navigation from (
select 'main' as id,page_title as title,navigation,null::timestamptz as created from km_boards where id=$1
union all select id::text,title,navigation,created from km_pages where board=$1
) pages order by created nulls first,id`,
    id,
  );
}

export async function changeContents(query, check, user, action, data, page) {
  const { id, key, title, target, viewport, entry } = data;
  const main = page === "main";
  const permitted = "trashed_at is null and (owner=$2 or editor::text=$3 or exists(select 1 from km_direct where member=$2 and board=$1 and permission='editor'))";
  const gate =
    "exists(select 1 from km_boards where id=$1 and " + permitted + ")";
  if (action !== "removeEntry")
    check(
      typeof title === "string" && title.trim() && title.trim().length <= 100,
      "Enter a name up to 100 characters.",
    );
  if (action === "newPage") {
    const [added] = await query(
      `insert into km_pages(board,id,title) select id,$4::uuid,$5 from km_boards where id=$1 and ${permitted} returning id`,
      id,
      user.id,
      key,
      randomUUID(),
      title.trim(),
    );
    check(added);
    return added.id;
  }
  if (action === "renamePage") {
    const rows = await query(
      main
        ? `update km_boards set page_title=$4 where id=$1 and ${permitted} returning id`
        : `update km_pages set title=$4 where board=$1 and id=$5 and ${gate} returning id`,
      id,
      user.id,
      key,
      title.trim(),
      ...(main ? [] : [page]),
    );
    check(rows.length);
    return page;
  }
  const remove = action === "removeEntry";
  const item = remove ? entry : randomUUID();
  let value;
  if (remove) check(typeof entry === "string" && /^[a-f0-9-]{36}$/.test(entry));
  else if (action === "bookmark") {
    check(
      viewport &&
        [viewport.x, viewport.y, viewport.zoom].every(Number.isFinite) &&
        viewport.zoom >= 0.1 &&
        viewport.zoom <= 30,
      "Invalid viewport",
    );
    value = {
      kind: "bookmark",
      title: title.trim(),
      x: viewport.x,
      y: viewport.y,
      zoom: viewport.zoom,
    };
  } else {
    check(target !== id, "Choose another board");
    const [available] = await query(
      `select b.id from km_boards b left join km_library l on b.id=l.board and l.member=$2
 where b.id=$1 and b.trashed_at is null and (b.owner=$2 or exists(select 1 from km_direct where board=b.id and member=$2) or l.access_key in (b.editor,b.viewer))`,
      target,
      user.id,
    );
    check(available, "Board unavailable");
    value = { kind: "link", title: title.trim(), target };
  }
  const update = remove ? "navigation - $4::text" : "navigation || $4::jsonb";
  const args = [
    id,
    user.id,
    key,
    remove ? item : JSON.stringify({ [item]: value }),
  ];
  const rows = await query(
    main
      ? `update km_boards set navigation=${update} where id=$1 and ${permitted} returning id`
      : `update km_pages set navigation=${update} where board=$1 and id=$5 and ${gate} returning id`,
    ...args,
    ...(main ? [] : [page]),
  );
  check(rows.length);
  return item;
}
