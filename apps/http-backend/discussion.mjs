import { randomUUID } from "node:crypto";
import mail from "nodemailer";

export async function grants(query, check, action, data, origin, user) {
  const { id, permission } = data;
  const email = String(data.email || "")
    .trim()
    .toLowerCase();
  let delivery;
  if (action !== "permissions") {
    check(
      email.length <= 254 &&
        /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email),
      "Enter a valid email.",
    );
    check(
      !(
        await query(
          "select id from km_google_accounts where id=$1 and email=$2",
          user.id,
          email,
        )
      ).length,
      "You own this board.",
    );
    if (action === "uninvite")
      await query(
        "delete from km_grants where board=$1 and email=$2",
        id,
        email,
      );
    else {
      check(["viewer", "commenter", "editor"].includes(permission));
      await query(
        "insert into km_grants(board,email,permission) values($1,$2,$3) on conflict(board,email) do update set permission=excluded.permission",
        id,
        email,
        permission,
      );
      delivery = "Access saved. Email disabled until SMTP is configured.";
      if (process.env.SMTP_URL && process.env.MAIL_FROM) {
        try {
          const transport = mail.createTransport(process.env.SMTP_URL);
          await transport.sendMail({
            from: process.env.MAIL_FROM,
            to: email,
            subject: "KeepMyNotes board invitation",
            text:
              "You have " +
              permission +
              " access. Sign in with this Google account to open " +
              origin +
              "/boards/" +
              id,
          });
          delivery = "Invitation sent.";
        } catch {
          delivery = "Access saved. Email delivery failed.";
        }
      }
    }
  }
  return {
    delivery,
    grants: await query(
      "select email,permission from km_grants where board=$1 order by email",
      id,
    ),
  };
}

export async function discuss(
  query,
  check,
  user,
  action,
  data,
  page,
  owner,
  canComment,
  notify,
) {
  const { id, thread, element, body, mention } = data;
  if (action === "discussion") {
    const posts = await query(
      "select p.*,a.display_name as name,m.display_name as mentioned from km_posts p join km_google_accounts a on a.id=p.author left join km_google_accounts m on m.id=p.mention where p.board=$1 and p.page=$2 order by p.created",
      id,
      page,
    );
    const members = await query(
      `select a.id,a.display_name as name from km_google_accounts a join km_library l on a.id=l.member join km_boards b on b.id=l.board left join km_direct d on d.board=b.id and d.member=a.id where b.id=$1 and a.id<>$2 and (b.owner=a.id or d.permission is not null or l.access_key in(b.editor,b.viewer))`,
      id,
      user.id,
    );
    const alerts = await query(
      "select n.id,n.reason,p.body,p.page,coalesce(p.parent,p.id) as thread from km_alerts n join km_posts p on p.id=n.post where p.board=$1 and n.member=$2 order by n.id desc",
      id,
      user.id,
    );
    return { posts, members, alerts };
  }
  if (action === "readAlert") {
    await query(
      "delete from km_alerts n using km_posts p where n.member=$1 and n.id=$2 and n.post=p.id and p.board=$3",
      user.id,
      data.alert,
      id,
    );
    return;
  }
  check(canComment);
  let root;
  if (thread) {
    [root] = await query(
      "select * from km_posts where id=$1 and board=$2 and page=$3 and parent is null",
      thread,
      id,
      page,
    );
    check(root, "Discussion unavailable.");
  }
  if (action === "resolve") {
    check(root && typeof data.resolved === "boolean");
    await query(
      "update km_posts set resolved=$1 where id=$2",
      data.resolved,
      thread,
    );
  } else {
    check(
      typeof body === "string" && body.trim() && body.length <= 4000,
      "Enter a comment up to 4000 characters.",
    );
    check(!root?.resolved, "Reopen this discussion first.");
    if (!root) {
      check(
        typeof element === "string" && /^[\w-]{1,100}$/.test(element),
        "Select an object first.",
      );
      const [row] = await query(
        "select case when $2='main' then scene->$3::text else (select scene->$3::text from km_pages where board=$1 and id::text=$2) end as item from km_boards where id=$1",
        id,
        page,
        element,
      );
      check(
        row?.item && !row.item.isDeleted,
        "Save the selected object first.",
      );
    }
    if (mention)
      check(
        (
          await query(
            "select member from km_library where member=$1 and board=$2",
            mention,
            id,
          )
        ).length && mention !== user.id,
        "Choose a board participant.",
      );
    const post = randomUUID();
    await query(
      "insert into km_posts(id,board,page,element,author,body,parent,mention) values($1,$2,$3,$4,$5,$6,$7,$8)",
      post,
      id,
      page,
      root?.element || element,
      user.id,
      body.trim(),
      thread || null,
      mention || null,
    );
    await query(
      `insert into km_alerts(member,post,reason) select distinct member,$1::uuid,case when member=$2 then 'Mention' when $3::uuid is null then 'Comment' else 'Reply' end from (select $4::uuid as member union select $2::uuid union select author from km_posts where id=$3 or parent=$3) r where member<>$5`,
      post,
      mention || null,
      thread || null,
      owner,
      user.id,
    );
  }
  notify();
}
