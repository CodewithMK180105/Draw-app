import Choice from "./choice";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import Thumbnail from "./thumbnail";
import { Icon } from "./brand";
import { Loader } from "./loader";
const views = [
  "My boards",
  "Recent",
  "Favorites",
  "Pinned",
  "Shared with me",
  "Archive",
  "Trash",
];
const labels = {
  create: "Create board",
  rename: "Save changes",
  newFolder: "Create folder",
  renameFolder: "Rename folder",
  removeFolder: "Remove folder",
  tags: "Save labels",
  folder: "Move board",
  trash: "Move to trash",
  purge: "Delete permanently",
};
export default function Library({ account, request, setAccount }) {
  const router = useRouter();
  const { boards, folders = [], trash = [] } = account;
  const [view, setView] = useState("My boards"),
    [query, search] = useState(""),
    [sort, setSort] = useState("recent");
  const [editing, edit] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [hits, setHits] = useState([]),
    [searching, setSearching] = useState(false);
  const [tag, setTag] = useState("");
  const term = query.trim().toLowerCase();
  const folder = folders.find((f) => f.id === view);
  const tags = [...new Set(boards.flatMap((b) => b.tags || []))].sort();
  const dialog = useRef(null);
  useEffect(() => {
    function dismiss(e) {
      document.querySelectorAll(".library details[open]").forEach((menu) => {
        if (e.key === "Escape" || !menu.contains(e.target)) menu.open = false;
      });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  function path(f) {
    const names = [];
    while (f) {
      names.unshift(f.title);
      f = folders.find((x) => x.id === f.parent);
    }
    return names.join(" / ");
  }
  function go(v) {
    setView(v);
    search("");
    setTag("");
    setError("");
  }
  function show(action, item) {
    const value =
      action === "tags"
        ? item.tags?.join(", ") || ""
        : action === "folder"
          ? item.folder || ""
          : (item?.title ?? (action === "create" ? "Untitled board" : ""));
    setError("");
    edit({ action, item, value });
  }
  useEffect(() => {
    if (editing && !dialog.current?.open) dialog.current?.showModal();
  }, [editing]);
  useEffect(() => {
    setHits([]);
    if (!term || view === "Trash") {
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(
      () =>
        request("search", { term })
          .then((ids) => {
            if (active) setHits(ids || []);
          })
          .catch((e) => {
            if (active) setError(e.message);
          })
          .finally(() => {
            if (active) setSearching(false);
          }),
      250,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term, view, request, boards]);
  async function run(action, data) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await request(
        action,
        action === "create" ? { ...data, folder: folder?.id } : data,
      );
      if (action === "create") {
        router.push("/boards/" + result.id);
        return;
      }
      edit(null);
      const next = await request("list");
      setAccount(next);
      if (action === "newFolder") go(result.id);
      if (action === "removeFolder") go(folder?.parent || "My boards");
      if (action === "organize" && data.field === "tags") setTag("");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const { action, item, value } = editing;
    if (action === "folder" || action === "tags")
      return run("organize", {
        field: action,
        id: item.id,
        value:
          action === "folder"
            ? value || null
            : value
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean),
      });
    run(action, { id: item?.id, title: value.trim(), parent: folder?.id });
  }
  const active = boards.filter((b) => !b.archived);
  let rows =
    view === "Trash"
      ? trash
      : term || tag
        ? boards
        : view === "Archive"
          ? boards.filter((b) => b.archived)
          : active.filter((b) => {
              switch (view) {
                case "Recent":
                  return b.opened;
                case "Favorites":
                  return b.favorite;
                case "Pinned":
                  return b.pinned;
                case "Shared with me":
                  return b.role && b.role !== "owner";
                case "My boards":
                  return !b.role || b.role === "owner";
                default:
                  return b.folder === view;
              }
            });
  rows = rows.filter(
    (b) =>
      (!tag || b.tags?.includes(tag)) &&
      (!term ||
        hits.includes(b.id) ||
        [
          b.title,
          path(folders.find((f) => f.id === b.folder)),
          ...(b.tags || []),
        ].some((t) => t.toLowerCase().includes(term))),
  );
  rows.sort((a, b) => {
    if (view === "Recent" && !term && !tag)
      return Date.parse(b.opened) - Date.parse(a.opened);
    return (
      Number(!!b.pinned) - Number(!!a.pinned) ||
      (sort === "name"
        ? a.title.localeCompare(b.title)
        : Date.parse(b.trashed_at || b.updated) -
          Date.parse(a.trashed_at || a.updated))
    );
  });
  const action = editing?.action;
  const input = [
    "create",
    "rename",
    "newFolder",
    "renameFolder",
    "tags",
  ].includes(action);
  function tree(parent, depth = 0) {
    return folders
      .filter((f) => f.parent === parent)
      .map((f) => (
        <div key={f.id}>
          <button
            style={{ paddingLeft: 12 + depth * 14 }}
            aria-pressed={view === f.id}
            onClick={() => go(f.id)}
          >
            <span aria-hidden="true">▱</span> {f.title}
          </button>
          {tree(f.id, depth + 1)}
        </div>
      ));
  }
  return (
    <section className="home library">
      <div className="dashboardHero">
        <div>
          <small>PERSONAL WORKSPACE</small>
          <h1>
            Welcome, <em>{account.name.split(" ")[0]}.</em>
          </h1>
          <button className="primary" onClick={() => show("create")}>
            ＋ New board
          </button>
        </div>
        <div className="deskArt" aria-hidden="true">
          {["diagram", "code", "pen"].map((name) => (
            <div key={name}>
              <Icon name={name} size={48} />
            </div>
          ))}
        </div>
      </div>
      <div className="libraryBody">
        <aside aria-label="Workspace navigation">
          <div className="views">
            {views.map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => go(v)}>
                {v}
              </button>
            ))}
          </div>
          <div className="folders">
            <small>FOLDERS</small>
            <button onClick={() => show("newFolder")}>
              {folder ? "＋ Subfolder" : "＋ New folder"}
            </button>
            {tree(null)}
          </div>
          {tags.length > 0 && (
            <div className="labels">
              <small>LABELS</small>
              {tags.map((t) => (
                <button
                  key={t}
                  aria-pressed={tag === t}
                  onClick={() => {
                    if (view === "Trash") setView("My boards");
                    setTag(tag === t ? "" : t);
                  }}
                >
                  #{t}
                </button>
              ))}
            </div>
          )}
        </aside>
        <div className="collection">
          <div className="boardFilters">
            <h2>
              {view === "Trash"
                ? "Trash"
                : term || tag
                  ? "Search results"
                  : folder
                    ? path(folder)
                    : view}{" "}
              <small>{rows.length}</small>
            </h2>
            <input
              type="search"
              aria-label="Search boards"
              placeholder={
                view === "Trash"
                  ? "Search trash…"
                  : "Search all boards, notes, code…"
              }
              maxLength={200}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {(view !== "Recent" || term || tag) && (
              <Choice
                label="Sort boards"
                value={sort}
                change={setSort}
                options={{ recent: "Last updated", name: "Name A–Z" }}
              />
            )}
          </div>
          {folder && !term && !tag && (
            <div className="folderTools">
              <button onClick={() => show("renameFolder", folder)}>
                Rename folder
              </button>
              <button onClick={() => show("removeFolder", folder)}>
                Remove folder
              </button>
            </div>
          )}
          {(tag || term) && (
            <div className="folderTools">
              {tag && <b>#{tag}</b>}
              <button
                onClick={() => {
                  search("");
                  setTag("");
                }}
              >
                Clear search
              </button>
              {searching && <Loader label="Searching content" />}
            </div>
          )}
          {error && !editing && <p role="alert">{error}</p>}
          {!rows.length && (
            <p className="emptyShelf">
              {term || tag
                ? "No matching boards."
                : view === "My boards"
                  ? "Your workspace is empty. Create a board to start drawing."
                  : view === "Shared with me"
                    ? "Open an invitation link to see the board here."
                    : "No boards here yet."}
            </p>
          )}
          <div className="cards">
            {rows.map((b) => {
              const owner = !b.role || b.role === "owner";
              const toggle = (field) =>
                run("organize", { id: b.id, field, value: !b[field] });
              const url =
                "/boards/" +
                b.id +
                (b.key ? "#key=" + encodeURIComponent(b.key) : "");
              const place = folders.find((f) => f.id === b.folder);
              return (
                <article key={b.id}>
                  <a href={b.trashed_at ? undefined : url}>
                    <Thumbnail board={b} request={request} />
                    <b>{b.title}</b>
                  </a>
                  <div className="meta">
                    {!owner && (
                      <span>
                        {b.role === "editor"
                          ? "Shared · Editor"
                          : b.role === "commenter"
                            ? "Shared · Commenter"
                            : "Shared · Viewer"}
                      </span>
                    )}
                    {b.archived && <span>Archived</span>}
                    {place && <span>{path(place)}</span>}
                    {b.tags?.map((t) => (
                      <button key={t} onClick={() => setTag(t)}>
                        #{t}
                      </button>
                    ))}
                  </div>
                  {!b.trashed_at && (
                    <div className="flags">
                      <button
                        aria-label="Favorite"
                        aria-pressed={!!b.favorite}
                        onClick={() => toggle("favorite")}
                      >
                        {b.favorite ? "★" : "☆"}
                      </button>
                      <button
                        aria-pressed={!!b.pinned}
                        onClick={() => toggle("pinned")}
                      >
                        {b.pinned ? "Unpin" : "Pin"}
                      </button>
                    </div>
                  )}
                  <footer>
                    <time>
                      {b.trashed_at
                        ? "Trashed "
                        : view === "Recent"
                          ? "Opened "
                          : ""}
                      {new Date(
                        b.trashed_at ||
                          (view === "Recent" ? b.opened : b.updated),
                      ).toLocaleDateString()}
                    </time>
                    {b.trashed_at ? (
                      <>
                        <button onClick={() => run("restore", { id: b.id })}>
                          Restore
                        </button>
                        <button onClick={() => show("purge", b)}>
                          Delete permanently
                        </button>
                      </>
                    ) : (
                      <>
                        {owner && (
                          <button onClick={() => show("rename", b)}>
                            Rename
                          </button>
                        )}
                        <details>
                          <summary>Organize</summary>
                          <div
                            onClick={(e) => {
                              e.currentTarget.parentElement.open = false;
                            }}
                          >
                            <button onClick={() => show("folder", b)}>
                              Move to folder
                            </button>
                            <button onClick={() => show("tags", b)}>
                              Edit labels
                            </button>
                            <button onClick={() => toggle("archived")}>
                              {b.archived ? "Unarchive" : "Archive"}
                            </button>
                          </div>
                        </details>
                        {owner && (
                          <button onClick={() => show("trash", b)}>
                            Delete
                          </button>
                        )}
                      </>
                    )}
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      </div>
      {editing && (
        <dialog
          ref={dialog}
          aria-labelledby="libraryTitle"
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) {
              edit(null);
              setError("");
            }
          }}
        >
          <form onSubmit={submit}>
            <h2 id="libraryTitle">
              {action === "create"
                ? "New board"
                : action === "rename"
                  ? "Rename board"
                  : action === "tags"
                    ? "Edit labels"
                    : labels[action]}
            </h2>
            {input ? (
              <label>
                {action === "tags"
                  ? "Labels separated by commas"
                  : action.endsWith("Folder")
                    ? "Folder name"
                    : "Board name"}
                <input
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  maxLength={
                    action === "tags"
                      ? 820
                      : action.endsWith("Folder")
                        ? 80
                        : 120
                  }
                  value={editing.value}
                  onChange={(e) => edit({ ...editing, value: e.target.value })}
                />
              </label>
            ) : action === "folder" ? (
              <label>
                Destination
                <Choice
                  label="Destination"
                  value={editing.value || "none"}
                  change={(v) =>
                    edit({ ...editing, value: v === "none" ? "" : v })
                  }
                  options={{
                    none: "No folder",
                    ...Object.fromEntries(folders.map((f) => [f.id, path(f)])),
                  }}
                />
              </label>
            ) : (
              <p>
                “{editing.item.title}” ·{" "}
                {action === "trash"
                  ? "Sharing links will stop working. You can restore this board from Trash."
                  : action === "purge"
                    ? "This removes the board permanently."
                    : "Boards will stay in your library. Remove subfolders first."}
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="row">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  edit(null);
                  setError("");
                }}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={
                  busy || (input && action !== "tags" && !editing.value.trim())
                }
              >
                {busy ? <Loader label="Saving" /> : labels[action]}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
