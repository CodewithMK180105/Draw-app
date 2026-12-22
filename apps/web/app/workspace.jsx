import { useParams } from "next/navigation";
import { ThemeSwitch, useDark } from "./theme";
import { Sketchbook } from "./landing";
import { Loader } from "./loader";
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
  const [message, setMessage] = useState(null);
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
      <div className="loginMark">
        <Icon name="pen" size={26} />
      </div>
      <small>KEEP MY NOTES</small>
      <h2>Welcome in.</h2>
      <p>
        Sign in with Google to open your boards. New here? Your first sign-in
        creates your account.
      </p>
      <div ref={host} />
      {message === null ? (
        <Loader label="Loading Google sign-in" />
      ) : (
        message && <p role="status">{message}</p>
      )}
      <a href="/#demo">Try the demo first →</a>
    </form>
  );
}
export default function Workspace() {
  const [account, setAccount] = useState(null),
    [board, setBoard] = useState(null),
    [error, setError] = useState(""),
    dark = useDark();
  const { id: boardId } = useParams();
  const [query, search] = useState("");
  const [sort, setSort] = useState("recent");
  const [loading, setLoading] = useState(!!localStorage.kmn);
  function attempt(fn) {
    setError("");
    setLoading(true);
    return fn()
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }
  function refresh() {
    return attempt(async () => {
      setBoard(null);
      const params = new URLSearchParams(location.hash.slice(1));
      const id = boardId,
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
      if (boardId === id) {
        location.replace("/boards");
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
      await refresh();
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
      if (action === "create") location.assign("/boards/" + result.id);
      else refresh();
    } catch (err) {
      setEditing({ ...editing, error: err.message });
    } finally {
      setSaving(false);
    }
  }
  const theme = <ThemeSwitch />;
  const boards = (account?.boards || []).filter((b) =>
    b.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (sort === "name") boards.sort((a, b) => a.title.localeCompare(b.title));
  return (
    <main className={dark ? "km night" : "km"}>
      {loading ? (
        <div className="waitScreen">
          <Loader label="Opening workspace" />
        </div>
      ) : board ? (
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
                }}
              >
                Sign out
              </button>
            )}
          </header>
          {error && (
            <p role="alert">
              {error} <a href="/boards">Back to boards</a>
            </p>
          )}
          {account ? (
            <section className="home">
              <div className="dashboardHero">
                <div>
                  <small>PERSONAL WORKSPACE</small>
                  <h1>
                    Welcome, <em>{account.name.split(" ")[0]}.</em>
                  </h1>
                  <button className="primary" onClick={() => change("create")}>
                    ＋ New board
                  </button>
                </div>
                <div className="deskArt" aria-hidden="true">
                  <div>
                    <Icon name="diagram" size={50} />
                  </div>
                  <div>
                    <Icon name="code" size={48} />
                  </div>
                  <div>
                    <Icon name="pen" size={50} />
                  </div>
                </div>
              </div>
              <div className="boardFilters">
                <h2>
                  My boards <small>{account.boards.length}</small>
                </h2>
                <input
                  type="search"
                  aria-label="Search boards"
                  placeholder="Search boards…"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <select
                  value={sort}
                  aria-label="Sort boards"
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="recent">Last updated</option>
                  <option value="name">Name A–Z</option>
                </select>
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
                          {saving ? (
                            <Loader label="Saving" />
                          ) : (
                            {
                              create: "Create board",
                              rename: "Save changes",
                              delete: "Delete permanently",
                            }[editing.action]
                          )}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )}
              <div className="cards">
                {boards.map((b) => (
                  <article key={b.id}>
                    <a href={"/boards/" + b.id}>
                      <div className="cover">
                        <div className="miniSketch">
                          <span />
                          <Icon name="arrow" size={32} />
                          <span />
                        </div>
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
              {!boards.length && account.boards.length > 0 && (
                <p>
                  No matching boards.{" "}
                  <button onClick={() => search("")}>Clear search</button>
                </p>
              )}
              {!account.boards.length && (
                <p>Your workspace is empty. Create a board to start drawing.</p>
              )}
            </section>
          ) : (
            <section className="entry">
              <div className="authIllustration">
                <Sketchbook />
                <h1>
                  Your ideas, <em>in orbit.</em>
                </h1>
              </div>
              <GoogleLogin login={login} />
            </section>
          )}
        </>
      )}
    </main>
  );
}
