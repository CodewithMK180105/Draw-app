import { useEffect, useState, useRef } from "react";
import { Loader } from "./loader";

const labels = {
  edit: "Saved changes",
  initial: "Original page",
  checkpoint: "Checkpoint",
  restore: "Restored",
  newPage: "Created page",
  renamePage: "Renamed page",
  bookmark: "Added bookmark",
  boardLink: "Linked board",
  removeEntry: "Removed navigation item",
  comment: "Commented",
  resolve: "Updated discussion",
  invite: "Updated access",
  uninvite: "Removed access",
  revoke: "Reset sharing links",
  rename: "Renamed board",
};
export default function History({ call, board, sync, pages, close }) {
  const [activity, tab] = useState(false),
    [data, setData] = useState(),
    [name, setName] = useState(""),
    [selected, select] = useState(),
    [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const seq = useRef(0);
  async function run(action = "history", more = false) {
    const n = ++seq.current;
    setBusy(true);
    fail("");
    try {
      if (action !== "history") {
        if (!sync.ready || sync.busy || sync.retry || sync.ticket)
          throw Error("Wait for the page to sync before continuing.");
        if (action === "checkpoint") {
          await call(action, { title: name });
          setName("");
        } else {
          const result = await call(action, {
            version: selected.id,
            revision: data.revision,
          });
          sync.apply(board.id, result.patch);
        }
      }
      const result = await call("history", {
        activity,
        before: more ? data.rows.at(-1).id : null,
      });
      if (n === seq.current) {
        setData(
          more
            ? {
                ...result,
                rows: [...data.rows, ...result.rows],
                revision: data.revision,
              }
            : result,
        );
        select(null);
      }
    } catch (e) {
      if (n === seq.current) fail(e.message);
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  useEffect(() => {
    setData(null);
    select(null);
    run();
  }, [activity]);
  return (
    <aside
      className="navigator timeline"
      aria-label="Page history"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") close();
      }}
    >
      <div className="navHead">
        <strong>History</strong>
        <button aria-label="Close history" onClick={close}>
          ×
        </button>
      </div>
      <div className="navLine">
        <button aria-pressed={!activity} onClick={() => tab(false)}>
          Page versions
        </button>
        <button aria-pressed={activity} onClick={() => tab(true)}>
          Board activity
        </button>
        <button
          aria-label="Refresh history"
          disabled={busy}
          onClick={() => run()}
        >
          ↻
        </button>
      </div>
      {!activity && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run("checkpoint");
          }}
        >
          <input
            aria-label="Checkpoint name"
            maxLength={100}
            placeholder="Name this version"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button disabled={busy || !name.trim()}>Save checkpoint</button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <Loader label="Updating history" />}
      {selected && (
        <div className="restoreConfirm">
          <b>Restore {selected.title || "revision " + selected.revision}?</b>
          <p>
            This replaces the canvas on this page for everyone. Later versions
            stay in history.
          </p>
          <div className="navLine">
            <button disabled={busy} onClick={() => select(null)}>
              Cancel
            </button>
            <button disabled={busy} onClick={() => run("restoreVersion")}>
              Confirm restore
            </button>
          </div>
        </div>
      )}
      {data && !data.rows.length && (
        <p>Changes will appear here when this page is saved.</p>
      )}
      {data?.rows.map((v) => (
        <div className="revision" key={v.id}>
          <small>
            {activity
              ? pages.find((p) => p.id === v.page)?.title
              : "Revision " + v.revision}{" "}
            · {labels[v.kind]}
          </small>
          {v.title && <strong>{v.title}</strong>}
          <p>
            {v.kind === "initial" ? "" : (v.author || "Contributor") + " · "}
            {new Date(v.created).toLocaleString()}
          </p>
          {!activity && board.links && v.revision !== data.revision && (
            <button
              disabled={busy}
              onClick={(e) => {
                select(v);
                e.currentTarget.closest("aside").scrollTop = 0;
              }}
            >
              Restore
            </button>
          )}
        </div>
      ))}
      {data?.more && (
        <button disabled={busy} onClick={() => run("history", true)}>
          Load older
        </button>
      )}
    </aside>
  );
}
