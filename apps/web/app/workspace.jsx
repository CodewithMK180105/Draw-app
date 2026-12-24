import Library from "./library";
import { recover } from "./drafts";
import { useParams } from "next/navigation";
import { ThemeSwitch, useDark } from "./theme";
import { Sketchbook } from "./landing";
import { Loader } from "./loader";
import { Brand, Icon } from "./brand";
import { useEffect, useState, useRef } from "react";
import { io } from "socket.io-client";
const socket = io(process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001", {
  transports: ["websocket"],
});
export function request(action, data = {}) {
  return new Promise((resolve, reject) =>
    socket
      .timeout(action === "config" || action === "list" ? 6000 : 30000)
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
export default function Workspace({ Canvas }) {
  const [account, setAccount] = useState(null),
    [board, setBoard] = useState(null),
    [error, setError] = useState(""),
    dark = useDark();
  const { id: boardId } = useParams();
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
      if (id) {
        const page = new URLSearchParams(location.search).get("page") || "main";
        const opened = {
          ...(await request("open", { id, key, page })),
          id,
          key,
          page,
        };
        try {
          setBoard(await recover(opened, request));
        } catch (failure) {
          if (failure instanceof DOMException)
            setBoard({ ...opened, storageError: true });
          else
            throw Error(
              "Recovery paused. Your local edits were retained. " +
                failure.message,
            );
        }
      }
    });
  }
  useEffect(() => {
    function closed(id) {
      if (boardId === id) {
        location.replace("/boards");
      }
    }
    socket.on("closed", closed);
    window.addEventListener("hashchange", refresh);
    refresh();
    return () => {
      if (boardId && socket.connected) request("leave").catch(() => {});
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
  const theme = <ThemeSwitch />;
  return (
    <main className={dark ? "km night" : "km"}>
      {loading ? (
        <div className="waitScreen">
          <Loader label="Opening workspace" />
        </div>
      ) : board ? (
        <Canvas
          {...{ board, socket, request, dark, theme }}
          library={account.boards}
        />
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
              {error} <button onClick={refresh}>Retry</button>{" "}
              <a href="/boards">Back to boards</a>
            </p>
          )}
          {account ? (
            <Library {...{ account, request, setAccount }} />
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
