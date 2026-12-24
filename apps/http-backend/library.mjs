import { randomUUID } from "node:crypto";

const accessible = `from km_boards b left join km_library l on l.board=b.id and l.member=$1 left join km_direct d on d.member=$1 and d.board=b.id
where (b.owner=$1 or (b.trashed_at is null and (l.access_key in (b.editor,b.viewer) or d.permission is not null)))`;

export async function listLibrary(query, user) {
  const folders = await query(
    "select id,title,parent from km_folders where member=$1 order by lower(title)",
    user.id,
  );
  const rows = await query(
    `select b.id,b.title,b.updated,b.trashed_at,l.opened,l.folder,l.tags,l.favorite,l.pinned,l.archived,
case when b.owner=$1 then 'owner' when d.permission is not null then d.permission when b.editor=l.access_key then 'editor' else 'viewer' end as role,
case when b.owner<>$1 and d.permission is null then l.access_key end as key
${accessible} order by b.updated desc`,
    user.id,
  );
  return {
    name: user.name,
    folders,
    boards: rows.filter((b) => !b.trashed_at),
    trash: rows.filter((b) => b.trashed_at),
  };
}
export async function searchContent(query, member, term, check) {
  check(
    typeof term === "string" && term.trim() && term.length <= 200,
    "Enter a search term up to 200 characters",
  );
  return (
    await query(
      `select b.id ${accessible} and b.trashed_at is null and exists (
select 1 from (select b.scene as items union all select p.scene from km_pages p where p.board=b.id) scenes cross join lateral jsonb_each(scenes.items) as element where element.value->>'isDeleted' is distinct from 'true'
and strpos(lower(concat_ws(' ',element.value->>'text',element.value#>>'{customData,kmn,text}')),lower($2))>0)`,
      member,
      term.trim(),
    )
  ).map((row) => row.id);
}
export async function folderAction(query, member, action, data, check) {
  const { id, title, parent } = data;
  if (action === "removeFolder") {
    const deleted = await query(
      "delete from km_folders where id=$1 and member=$2 and not exists(select 1 from km_folders where parent=$1) returning id",
      id,
      member,
    );
    check(deleted.length, "Move or remove subfolders first.");
    return deleted[0];
  }
  check(
    typeof title === "string" && title.trim() && title.length <= 80,
    "Use a folder name of 1–80 characters.",
  );
  if (action === "newFolder") {
    const rows = await query(
      `insert into km_folders(id,member,title,parent)
select $1,$2,$3,$4::uuid where $4::uuid is null or exists(select 1 from km_folders where id=$4 and member=$2) returning id`,
      randomUUID(),
      member,
      title.trim(),
      parent ?? null,
    );
    check(rows.length);
    return rows[0];
  }
  const rows = await query(
    "update km_folders set title=$1 where member=$2 and id=$3 returning id",
    title.trim(),
    member,
    id,
  );
  check(rows.length);
  return rows[0];
}
export async function organize(query, member, id, data, check) {
  const { field, value } = data;
  check(["folder", "tags", "favorite", "pinned", "archived"].includes(field));
  let clean = value;
  if (field === "folder") {
    if (value !== null)
      check(
        (
          await query(
            "select id from km_folders where id=$1 and member=$2",
            value,
            member,
          )
        ).length,
      );
  } else if (field === "tags") {
    check(
      Array.isArray(value) &&
        value.length <= 20 &&
        value.every(
          (t) =>
            typeof t === "string" &&
            t.trim() &&
            t.length <= 40 &&
            !t.includes(","),
        ),
      "Use up to 20 labels, each 1–40 characters.",
    );
    clean = [...new Set(value.map((t) => t.trim().toLowerCase()))];
  } else check(typeof value === "boolean");
  const result = await query(
    `insert into km_library(member,board,${field}) select $1,b.id,$3 ${accessible} and b.id=$2 and b.trashed_at is null
on conflict(member,board) do update set ${field}=excluded.${field} returning board`,
    member,
    id,
    clean,
  );
  check(result.length);
}
