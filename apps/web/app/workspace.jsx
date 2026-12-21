import { useEffect, useState } from "react";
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
export default function Workspace() {
  const [account, setAccount] = useState(null),
    [board, setBoard] = useState(null),
    [error, setError] = useState(""),
    [signup, setSignup] = useState(false),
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
      if (!localStorage.kmn && key) localStorage.kmn = await request("guest");
      if (!localStorage.kmn) return;
      try {
        setAccount(await request("list"));
      } catch (e) {
        if (e.message.startsWith("Session")) delete localStorage.kmn;
        throw e;
      }
      if (id) setBoard({ ...(await request("open", { id, key })), id, key });
      else await request("leave");
    });
  }
  useEffect(() => {
    function closed(id) {
      if (location.hash.includes(id)) {
        location.hash = "";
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
            <strong>
              <i>K</i> KeepMyNotes
            </strong>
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
              {error} <a href="/">Back to boards</a>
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
                      <div className="cover">◇ → ▢</div>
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
              {account.name.startsWith("Guest ") && (
                <p>
                  Guest boards are accessible with this browser session for
                  seven days. Export before signing out.
                </p>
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
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  login(
                    signup ? "signup" : "signin",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                <h2>{signup ? "Create account" : "Welcome back"}</h2>
                <label>
                  Email
                  <input name="email" type="email" required />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    name="password"
                    required
                    minLength={8}
                  />
                </label>
                <button className="primary">
                  {signup ? "Sign up" : "Sign in"}
                </button>
                <button type="button" onClick={() => setSignup(!signup)}>
                  {signup ? "Use existing account" : "Create an account"}
                </button>
                <button type="button" onClick={() => login("guest")}>
                  Continue as guest →
                </button>
              </form>
            </section>
          )}
        </>
      )}
    </main>
  );
}
