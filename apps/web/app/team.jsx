import { createPortal } from "react-dom";
import { useState, useEffect, useRef } from "react";
import Choice from "./choice";
import { Loader } from "./loader";

export function Access({ call }) {
  const [rows, setRows] = useState([]),
    [email, setEmail] = useState(""),
    [role, setRole] = useState("viewer"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function send(action, address) {
    setBusy(true);
    try {
      const result = await call(action, { email: address, permission: role });
      setRows(result.grants);
      setMessage(result.delivery || "");
      if (action === "invite") setEmail("");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    send("permissions");
  }, []);
  return (
    <div className="directAccess">
      <h3>Invite by email</h3>
      <p>
        Use their Google account address. Direct permissions are separate from
        shared links.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send("invite", email);
        }}
      >
        <input
          type="email"
          required
          aria-label="Google email"
          placeholder="teammate@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Choice
          label="Access level"
          options={{
            viewer: "Viewer",
            commenter: "Commenter",
            editor: "Editor",
          }}
          value={role}
          change={setRole}
        />
        <button className="primary" disabled={busy}>
          Invite
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {rows.map((r) => (
        <div className="navLine" key={r.email}>
          <span>
            {r.email} · {r.permission}
          </span>
          <button
            disabled={busy}
            onClick={() => {
              setEmail(r.email);
              setRole(r.permission);
            }}
          >
            Change
          </button>
          <button disabled={busy} onClick={() => send("uninvite", r.email)}>
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}

export function useFollow(api, socket, people, page) {
  const [following, follow] = useState("");
  useEffect(() => {
    if (!api) return;
    if (following && !people.some((p) => p.id === following && p.page === page))
      follow("");
    function move(sid, v) {
      if (sid !== following) return;
      const { width, height } = api.getAppState();
      api.updateScene({
        appState: {
          scrollX: width / 2 / v.zoom - v.x,
          scrollY: height / 2 / v.zoom - v.y,
          zoom: { value: v.zoom },
        },
      });
    }
    socket.on("viewport", move);
    const timer = setInterval(() => {
      if (!socket.connected || following || people.length < 2) return;
      const { width, height, scrollX, scrollY, zoom } = api.getAppState();
      socket.volatile.emit("viewport", {
        x: width / 2 / zoom.value - scrollX,
        y: height / 2 / zoom.value - scrollY,
        zoom: zoom.value,
      });
    }, 180);
    return () => {
      clearInterval(timer);
      socket.off("viewport", move);
    };
  }, [api, socket, following, people, page]);
  return [following, follow];
}

export function Discussion({ board, call, api, socket, open, show, sync }) {
  const [info, setInfo] = useState(),
    [error, setError] = useState(""),
    [body, setBody] = useState(""),
    [reply, setReply] = useState(""),
    [mention, setMention] = useState("none"),
    [target, setTarget] = useState(""),
    [busy, setBusy] = useState(false);
  const [objects, setObjects] = useState([]);
  const seq = useRef(0);
  async function refresh() {
    const n = ++seq.current;
    try {
      const next = await call("discussion");
      if (n === seq.current) setInfo(next);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    function changed(id) {
      if (id === board.id) refresh();
    }
    refresh();
    socket
      .on("discussionChanged", changed)
      .on("connect", refresh)
      .on("presence", refresh);
    return () => {
      socket
        .off("discussionChanged", changed)
        .off("connect", refresh)
        .off("presence", refresh);
    };
  }, [board.id, socket]);
  useEffect(() => {
    if (!api || !open) return;
    function inspect() {
      const items = api.getSceneElements();
      setObjects(items);
      const selected = items.find(
        (o) => api.getAppState().selectedElementIds[o.id],
      );
      if (selected) setTarget(selected.id);
    }
    inspect();
    let previous = api.getAppState().selectedElementIds,
      last = api.getSceneElements();
    return api.onChange((items, state) => {
      if (previous !== state.selectedElementIds || last !== items) {
        previous = state.selectedElementIds;
        last = items;
        inspect();
      }
    });
  }, [api, open]);
  async function save(action, params) {
    setBusy(true);
    setError("");
    try {
      await call(action, params);
      if (action === "comment") {
        setBody("");
        setReply("");
        setMention("none");
      }
      await refresh();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const labels = Object.fromEntries(
    objects.map((o, i) => [
      o.id,
      i + 1 + ". " + (o.name || o.text || o.type).slice(0, 40),
    ]),
  );
  function visit(id) {
    const o = objects.find((item) => item.id === id);
    if (o) {
      api.scrollToContent(o, { fitToContent: true });
      setTarget(id);
    } else setError("This object was removed or its group is collapsed.");
  }
  function post(p) {
    return (
      <div key={p.id} className="post">
        <b>{p.name}</b>
        <p>
          {p.mentioned && <strong>@{p.mentioned} </strong>}
          {p.body}
        </p>
      </div>
    );
  }
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("thread");
    if (open && id && info)
      document
        .getElementById("thread-" + id)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, !!info]);
  const alerts = info?.alerts || [];
  return (
    <>
      <button disabled={!api} aria-expanded={open} onClick={() => show(!open)}>
        Comments{alerts.length ? " · " + alerts.length : ""}
      </button>
      {open &&
        createPortal(
          <aside
            className="navigator discussions"
            aria-label="Discussions"
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape") show(false);
            }}
          >
            <div className="navHead">
              <strong>Comments</strong>
              <button aria-label="Close comments" onClick={() => show(false)}>
                ×
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
            {!info && !error && <Loader label="Loading discussions" />}
            {alerts.length > 0 && (
              <>
                <h3>Notifications</h3>
                {alerts.map((a) => (
                  <button
                    className="notice"
                    key={a.id}
                    onClick={async () => {
                      if (
                        a.page !== board.page &&
                        (sync.busy ||
                          sync.retry ||
                          Object.keys(sync.pending).length)
                      )
                        return setError("Wait for your edits to save.");
                      if (!(await save("readAlert", { alert: a.id }))) return;
                      if (a.page !== board.page) {
                        const url = new URL(location.href);
                        url.searchParams.set("page", a.page);
                        url.searchParams.delete("bookmark");
                        url.searchParams.set("thread", a.thread);
                        location.assign(url.href);
                      } else
                        document
                          .getElementById("thread-" + a.thread)
                          ?.scrollIntoView({ block: "nearest" });
                    }}
                  >
                    {a.reason} · {a.body.slice(0, 60)}
                  </button>
                ))}
              </>
            )}
            {board.comment && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save("comment", {
                    thread: reply || null,
                    element: target,
                    body,
                    mention: mention === "none" ? null : mention,
                  });
                }}
              >
                {reply ? (
                  <button type="button" onClick={() => setReply("")}>
                    Cancel reply
                  </button>
                ) : objects.length ? (
                  <Choice
                    label="Comment on object"
                    options={labels}
                    value={target}
                    change={(v) => visit(v)}
                  />
                ) : (
                  <p>Draw or select an object to start a discussion.</p>
                )}
                <textarea
                  aria-label="Message"
                  placeholder={reply ? "Write a reply…" : "Add a comment…"}
                  maxLength={4000}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
                <div className="navLine">
                  <Choice
                    label="Mention participant"
                    options={{
                      none: "@ Mention",
                      ...Object.fromEntries(
                        (info?.members || []).map((m) => [m.id, "@" + m.name]),
                      ),
                    }}
                    value={mention}
                    change={setMention}
                  />
                  <button
                    className="primary"
                    disabled={
                      busy || !body.trim() || (!reply && !labels[target])
                    }
                  >
                    {reply ? "Send reply" : "Post"}
                  </button>
                </div>
              </form>
            )}
            <h3>On this page</h3>
            {info && !info.posts.length && <p>No discussions yet.</p>}
            {info?.posts
              .filter((p) => !p.parent)
              .map((p) => (
                <section key={p.id} id={"thread-" + p.id} className="thread">
                  <button onClick={() => visit(p.element)}>
                    {labels[p.element] || "Find object"} ↗
                  </button>
                  {post(p)}
                  {info.posts.filter((r) => r.parent === p.id).map(post)}
                  {p.resolved && <small>✓ Resolved</small>}
                  {board.comment && (
                    <div className="navLine">
                      {!p.resolved && (
                        <button
                          onClick={() => {
                            setReply(p.id);
                            document
                              .querySelector(".discussions textarea")
                              ?.focus();
                          }}
                        >
                          Reply
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() =>
                          save("resolve", {
                            thread: p.id,
                            resolved: !p.resolved,
                          })
                        }
                      >
                        {p.resolved ? "Reopen" : "Resolve"}
                      </button>
                    </div>
                  )}
                </section>
              ))}
          </aside>,
          document.querySelector(".km"),
        )}
    </>
  );
}
