import { Brand, Icon } from "./brand";
import { useEffect, useState, useRef } from "react";
import { io } from "socket.io-client";
import Canvas from "./canvas";
const socket = io(process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001", {
  transports: ["websocket"],
});
export function request(action, data = {}) {
  return new Promise((resolve, reject) =>
    socket
      .timeout(30000)
      .emit(
        "request",
        { action, data: { ...data, token: localStorage.kmn } },
        (err, result) => {
          if (err || result.error)
            reject(Error(result?.error || "Connection lost. Please retry."));
          else resolve(result.value);
        },
      ),
  );
}
function GoogleLogin({ login }) {
  const host = useRef(null);
  const [message, setMessage] = useState("Loading Google sign-in…");
  useEffect(() => {
    let active = true;
    const script = document.createElement("script");
    request("config")
      .then(({ clientId }) => {
        if (!active) return;
        if (!clientId)
          return setMessage(
            "Google sign-in requires GOOGLE_CLIENT_ID in the server environment.",
          );
        script.src = "https://accounts.google.com/gsi/client";
        script.onload = () => {
          if (!active) return;
          setMessage("");
          const google = window.google.accounts.id;
          google.initialize({
            client_id: clientId,
            callback: ({ credential }) => login("google", { credential }),
          });
          google.renderButton(host.current, {
            type: "standard",
            size: "large",
            text: "continue_with",
            shape: "pill",
          });
        };
        script.onerror = () =>
          setMessage(
            "Google could not load. Check your connection and reload.",
          );
        document.head.append(script);
      })
      .catch((e) => setMessage(e.message));
    return () => {
      active = false;
      script.remove();
    };
  }, []);
  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <h2>Open your workspace</h2>
      <p>Sign in or create an account with Google.</p>
      <div ref={host} />
      {message && <p role="status">{message}</p>}
    </form>
  );
}
export default function Workspace() {
  const [account, setAccount] = useState(null),
    [board, setBoard] = useState(null),
    [error, setError] = useState(""),
    [dark, setDark] = useState(localStorage.theme === "dark");
  function attempt(fn) {
    setError("");
    fn().catch((e) => setError(e.message));
  }
  function refresh() {
    attempt(async () => {
      setBoard(null);
      const params = new URLSearchParams(location.hash.slice(1));
      const id = params.get("id"),
        key = params.get("key");

      if (!localStorage.kmn) return;
      try {
        setAccount(await request("list"));
      } catch (e) {
        if (e.message.startsWith("Session")) {
          delete localStorage.kmn;
          setAccount(null);
          return;
        }
        throw e;
      }
      if (id) setBoard({ ...(await request("open", { id, key })), id, key });
      else await request("leave");
    });
  }
  useEffect(() => {
    function closed(id) {
      if (location.hash.includes(id)) {
        location.hash = "boards";
        alert("Board closed or sharing links reset.");
      }
    }
    socket.on("closed", closed);
    window.addEventListener("hashchange", refresh);
    refresh();
    return () => {
      socket.off("closed", closed);
      window.removeEventListener("hashchange", refresh);
    };
  }, []);
  function login(action, data) {
    attempt(async () => {
      localStorage.kmn = await request(action, data);
      refresh();
    });
  }
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  function change(action, b) {
    setError("");
    setEditing({ action, id: b?.id, title: b?.title ?? "Untitled board" });
  }
  async function submit(e) {
    e.preventDefault();
    if (saving) return;
    const { action, id, title } = editing;
    setSaving(true);
    try {
      const result = await request(action, { id, title: title.trim() });
      setEditing(null);
      if (action === "create") location.hash = "id=" + result.id;
      else refresh();
    } catch (err) {
      setEditing({ ...editing, error: err.message });
    } finally {
      setSaving(false);
    }
  }
  const theme = (
    <button
      onClick={() => {
        localStorage.theme = dark ? "light" : "dark";
        setDark(!dark);
      }}
    >
      {dark ? "☀ Light" : "☾ Dark"}
    </button>
  );
  return (
    <main className={dark ? "km night" : "km"}>
      {board ? (
        <Canvas {...{ board, socket, request, dark, theme }} />
      ) : (
        <>
          <header>
            <Brand />
            <span />
            {theme}
            {account && (
              <button
                onClick={() => {
                  delete localStorage.kmn;
                  location.replace("/");
                  location.reload();
                }}
              >
                Sign out
              </button>
            )}
          </header>
          {error && (
            <p role="alert">
              {error} <a href="#boards">Back to boards</a>
            </p>
          )}
          {account ? (
            <section className="home">
              <small>PERSONAL WORKSPACE · {account.name}</small>
              <div className="row">
                <h1>My boards</h1>
                <button className="primary" onClick={() => change("create")}>
                  ＋ New board
                </button>
              </div>
              {editing && (
                <div className="veil">
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="board-heading"
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && !saving) setEditing(null);
                    }}
                  >
                    <form onSubmit={submit}>
                      <h2 id="board-heading">
                        {
                          {
                            create: "New board",
                            rename: "Rename board",
                            delete: "Delete board?",
                          }[editing.action]
                        }
                      </h2>
                      {editing.action === "delete" ? (
                        <p>Permanently delete “{editing.title}”?</p>
                      ) : (
                        <label>
                          Board name
                          <input
                            autoFocus
                            onFocus={(e) => e.target.select()}
                            required
                            maxLength={120}
                            value={editing.title}
                            disabled={saving}
                            onChange={(e) =>
                              setEditing({ ...editing, title: e.target.value })
                            }
                          />
                        </label>
                      )}
                      {editing.error && <p role="alert">{editing.error}</p>}
                      <div className="row">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setEditing(null)}
                        >
                          Cancel
                        </button>
                        <button
                          className="primary"
                          disabled={saving || !editing.title.trim()}
                        >
                          {saving
                            ? "Saving…"
                            : {
                                create: "Create board",
                                rename: "Save changes",
                                delete: "Delete permanently",
                              }[editing.action]}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )}
              <div className="cards">
                {account.boards.map((b) => (
                  <article key={b.id}>
                    <a href={"#id=" + b.id}>
                      <div className="cover">
                        <Icon name="diagram" size={44} />
                      </div>
                      <b>{b.title}</b>
                    </a>
                    <footer>
                      {new Date(b.updated).toLocaleDateString()}
                      <span />
                      <button onClick={() => change("rename", b)}>
                        Rename
                      </button>
                      <button onClick={() => change("delete", b)}>
                        Delete
                      </button>
                    </footer>
                  </article>
                ))}
              </div>
              {!account.boards.length && (
                <p>Your workspace is empty. Create a board to start drawing.</p>
              )}
            </section>
          ) : (
            <section className="entry">
              <div>
                <small>KEEP MY NOTES / WORKSPACE</small>
                <h1>
                  Think on a<br />
                  shared canvas.
                </h1>
                <p>Sketch diagrams, write notes and explore code together.</p>
              </div>
              <GoogleLogin login={login} />
            </section>
          )}
        </>
      )}
    </main>
  );
}
