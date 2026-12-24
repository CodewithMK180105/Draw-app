import { randomInt } from "node:crypto";

function source(page) {
  return page === "main"
    ? "km_boards where id=$1 and $2::text='main'"
    : "km_pages where board=$1 and id::text=$2";
}

// Commit the materialized page and its journal together. Keep a full
// baseline every 30 revisions, with element changes in between.
export async function commit(
  query,
  id,
  page,
  member,
  key,
  revision,
  patch,
  operation,
  restored = null,
) {
  const main = page === "main";
  const gate =
    "trashed_at is null and (owner=$3 or editor::text=$4 or exists(select 1 from km_direct where board=$1 and member=$3 and permission='editor'))";
  const update = main
    ? "update km_boards set updated=now(),scene=scene||$6::jsonb,revision=revision+1 where id=$1 and revision=$5 and " +
      gate
    : "update km_pages set scene=scene||$6::jsonb,revision=revision+1 where board=$1 and id::text=$2 and revision=$5 and exists(select 1 from km_boards where id=$1 and " +
      gate +
      ")";
  const rows = await query(
    `with changed as (${update} returning revision,scene)
 ${main ? "" : ", touched as (update km_boards set updated=now() where id=$1 and exists(select 1 from changed))"}
 insert into km_versions(board,page,revision,actor,kind,payload,snapshot,operation,title)
 select $1,$2,0::bigint,$3,'initial',scene,true,null::uuid,null::text from ${source(page)} and exists(select 1 from changed where revision=1)
 union all
 select $1,$2,revision,$3,case when $8::text is null then 'edit' else 'restore' end,
 case when revision%30=0 or $8 is not null then scene else $6::jsonb end,
 revision%30=0 or $8 is not null,$7::uuid,$8 from changed order by 3 returning revision`,
    id,
    page,
    member,
    key,
    revision,
    JSON.stringify(patch),
    operation || null,
    restored,
  );
  return rows.length > 0;
}

export async function history(query, check, user, action, data, page, owner) {
  const { id, title, version, before } = data;
  if (action === "checkpoint") {
    check(
      typeof title === "string" && title.trim() && title.length <= 100,
      "Name your checkpoint in 100 characters or fewer.",
    );
    const [saved] = await query(
      `insert into km_versions(board,page,revision,actor,kind,title,payload,snapshot)
 select $1,$2,revision,$3,'checkpoint',$4,scene,true from ${source(page)} returning id`,
      id,
      page,
      user.id,
      title.trim(),
    );
    check(saved, "Page not found");
    return saved;
  }
  const [current] = await query(
    "select revision" +
      (action === "restoreVersion" ? ",scene" : "") +
      " from " +
      source(page),
    id,
    page,
  );
  check(current, "Page not found");
  if (action === "history") {
    const activity = data.activity === true;
    check(!before || /^\d{1,18}$/.test(before));
    const rows = await query(
      `select v.id,v.page,v.kind,v.revision,v.created,v.title,a.display_name as author
 from km_versions v left join km_google_accounts a on a.id=v.actor where v.board=$1 and
 ($2::text is null or (v.page=$2 and v.payload is not null)) and ($3::bigint is null or v.id<$3)
 order by v.id desc limit 51`,
      id,
      activity ? null : page,
      before || null,
    );
    return {
      revision: current.revision,
      rows: rows.slice(0, 50),
      more: rows.length > 50,
    };
  }
  check(owner);
  check(
    String(current.revision) === String(data.revision),
    "Page changed. Refresh history before restoring.",
  );
  check(/^\d{1,18}$/.test(version), "Invalid version");
  const [target] = await query(
    "select revision,title from km_versions where board=$1 and page=$2 and id=$3 and payload is not null",
    id,
    page,
    version,
  );
  check(target, "Version unavailable");
  // Named checkpoints can also be the first snapshot on an older board.
  const [snapshot] = await query(
    "select payload,revision from km_versions where board=$1 and page=$2 and snapshot and revision<=$3 order by revision desc,id desc limit 1",
    id,
    page,
    target.revision,
  );
  check(snapshot);
  const entries = await query(
    "select payload from km_versions where board=$1 and page=$2 and revision>$3 and revision<=$4 and kind='edit' order by revision",
    id,
    page,
    snapshot.revision,
    target.revision,
  );
  const scene = Object.assign(
    Object.create(null),
    snapshot.payload,
    ...entries.map((r) => r.payload),
  );
  const merged = Object.fromEntries(
    [...new Set([...Object.keys(current.scene), ...Object.keys(scene)])].map(
      (k) => {
        const prior = current.scene[k],
          saved = scene[k];
        return [
          k,
          {
            ...(saved || prior),
            isDeleted: !saved || !!saved.isDeleted,
            version: Math.max(prior?.version || 0, saved?.version || 0) + 1,
            versionNonce: randomInt(1, 2147483647),
          },
        ];
      },
    ),
  );
  check(
    await commit(
      query,
      id,
      page,
      user.id,
      null,
      current.revision,
      merged,
      null,
      target.title || "Revision " + target.revision,
    ),
    "Page changed. Refresh history before restoring.",
  );
  return { patch: merged };
}
