import { storeDraft, forget } from "./drafts";
import History from "./history";
import Presentation, { usePresentation } from "./presentation";
import { Access, Discussion, useFollow } from "./team";
import Navigation from "./navigation";
import { orderScene } from "./scene-order";
import { Loader } from "./loader";
import { Icon } from "./brand";
import Choice from "./choice";
import { useState, useRef, useEffect } from "react";
import {
  Excalidraw,
  CaptureUpdateAction,
  exportToCanvas,
  convertToExcalidrawElements,
  newElementWith,
  restoreElements,
  serializeAsJSON,
  loadFromBlob,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import Card, { renderCard } from "./card";
import { InsertMenu } from "./notes";
import PdfImport from "./pdf";
const stamp = (e) => e.version + ":" + e.versionNonce;
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export default function Canvas({
  board,
  socket,
  request,
  dark,
  theme,
  library,
}) {
  const { id, key, write, title, links } = board;
  const [timeline, setTimeline] = useState(false);
  const [warning, warn] = useState(
    board.storageError
      ? "Browser recovery storage unavailable."
      : board.recovered
        ? "Recovered unsent edits."
        : "",
  );
  const [nav, setNav] = useState(false);
  const [menu, setMenu] = useState(false),
    [pdf, setPdf] = useState(null);
  const fileInput = useRef(null);
  const [savedComponents] = useState(() => ({
    current: JSON.stringify(board.components || []),
  }));
  const componentQueue = useRef(Promise.resolve());
  function persistLibrary(items) {
    const json = JSON.stringify(items);
    if (savedComponents.current === json) return;
    savedComponents.current = json;
    componentQueue.current = componentQueue.current
      .then(() => request("saveComponents", { items }))
      .catch((e) => {
        savedComponents.current = null;
        setStatus("Library • " + e.message);
      });
    return componentQueue.current;
  }
  const [pages, setPages] = useState(
    board.pages || [{ id: "main", title: "Page 1" }],
  );
  const call = (action, data) =>
    request(action, { id, key, page: board.page, ...data });
  useEffect(() => {
    const updatePages = (room, rows) => {
      if (room === id) setPages(rows);
    };
    socket.on("contents", updatePages);
    return () => {
      socket.off("contents", updatePages);
    };
  }, [socket, id]);
  const [api, setApi] = useState(null),
    [status, setStatus] = useState(write ? "Saved" : "View only"),
    [card, setCard] = useState(null),
    [share, setShare] = useState(false);
  const session = usePresentation(socket, api);
  const presenting = !!session.mode;
  function present(mode) {
    setComments(false);
    setNav(false);
    setTimeline(false);
    follow("");
    session.setMode(mode);
  }
  const [people, setPeople] = useState(board.people || []);
  const [following, follow] = useFollow(api, socket, people, board.page);
  const [comments, setComments] = useState(() =>
    new URLSearchParams(location.search).has("thread"),
  );
  const [copy, setCopy] = useState("");
  const [reset, setReset] = useState(false);
  useEffect(() => {
    function left(id) {
      setPeople((prev) => prev.filter((person) => person.id !== id));
    }
    socket.on("presence", setPeople).on("departed", left);
    return () => {
      socket.off("presence", setPeople).off("departed", left);
    };
  }, [socket]);
  const [sync] = useState(() => ({
    base: { ...board.scene },
    known: new Map(Object.values(board.scene).map((e) => [e.id, stamp(e)])),
    files: new Set(Object.keys(board.files)),
    pending: {},
    hidden: new Map(),
    folded: new Set(),
    busy: false,
    ready: socket.connected && navigator.onLine,
  }));
  const [initialElements] = useState(() =>
    restoreElements(orderScene(Object.values(board.scene)), null),
  );
  const elements = () => api.getSceneElementsIncludingDeleted();
  const allElements = () =>
    orderScene([...elements(), ...sync.hidden.values()]);
  const update = (items, local = false) =>
    api.updateScene({
      elements: local ? orderScene(items, false) : items,
      captureUpdate: local
        ? CaptureUpdateAction.IMMEDIATELY
        : CaptureUpdateAction.NEVER,
    });
  function storageFailure() {
    warn("Local recovery unavailable. Keep this tab open until saved.");
  }
  function batch() {
    const patch = structuredClone(sync.pending);
    const base = {},
      files = [];
    for (const e of Object.values(patch)) {
      base[e.id] = sync.inFlight?.[e.id] || sync.base[e.id];
      if (
        !e.isDeleted &&
        e.fileId &&
        !e.customData?.kmn &&
        !sync.files.has(e.fileId)
      ) {
        const file = api.getFiles()[e.fileId];
        if (file) files.push(file);
      }
    }
    return { patch, base, files, ...sync.ticket };
  }
  function backup() {
    clearTimeout(sync.backup);
    sync.backup = null;
    if (!sync.ticket) return;
    const draft = batch();
    storeDraft(board, draft)
      .then(() => {
        if (!sync.ready && sync.ticket?.operation === draft.operation)
          setStatus("Offline · saved locally");
      })
      .catch(storageFailure);
  }
  async function flush() {
    if (sync.busy || (!sync.retry && !sync.ticket)) return;
    if (!sync.ready || !socket.connected || !navigator.onLine) {
      backup();
      return;
    }
    sync.busy = true;
    clearTimeout(sync.backup);
    sync.backup = null;
    const outgoing = sync.retry || batch();
    if (!sync.retry) {
      sync.pending = {};
      sync.ticket = null;
    }
    const { patch, base, operation } = outgoing;
    sync.inFlight = patch;
    setStatus("Saving…");
    try {
      await storeDraft(board, outgoing).catch(storageFailure);
      for (const e of Object.values(patch)) {
        if (
          !e.customData?.kmn &&
          e.fileId &&
          !e.isDeleted &&
          !sync.files.has(e.fileId)
        ) {
          const file =
            api.getFiles()[e.fileId] ||
            outgoing.files.find((f) => f.id === e.fileId);
          if (!file || file.dataURL.length > 7000000)
            throw Error("Missing image or image over 5 MB");
          await call("upload", { file });
          sync.files.add(e.fileId);
        }
      }
      const result = await call("save", { patch, base, operation });
      const committed = result?.patch || patch;
      sync.retry = null;
      sync.inFlight = null;
      const reconciled = {};
      for (const [k, e] of Object.entries(committed)) {
        sync.base[k] = sync.pending[k] ? patch[k] : e;
        if (stamp(e) !== stamp(patch[k])) reconciled[k] = e;
      }
      if (Object.keys(reconciled).length) sync.apply?.(id, reconciled);
      if (board.accountId) forget(operation).catch(storageFailure);
      sync.busy = false;
      if (sync.ticket) flush();
      else setStatus(sync.ready ? "Saved" : "Offline");
    } catch (e) {
      sync.busy = false;
      sync.retry = outgoing;
      setStatus(sync.ready ? e.message + " • Retry" : "Offline · pending");
      if (
        sync.ready &&
        socket.connected &&
        e.message.includes("Connection lost")
      )
        sync.timer = setTimeout(flush, 1500);
    }
  }
  function changed(items) {
    if (!write || !api) return;
    let dirty = false;
    for (const e of items)
      if (sync.known.get(e.id) !== stamp(e)) {
        sync.known.set(e.id, stamp(e));
        sync.pending[e.id] = e;
        dirty = true;
      }
    if (dirty) {
      sync.ticket ??= { operation: crypto.randomUUID(), created: Date.now() };
      setStatus(sync.ready ? "Saving…" : "Offline · pending");
      sync.backup ??= setTimeout(backup, 60);
      clearTimeout(sync.timer);
      sync.timer = setTimeout(flush, 180);
    }
  }
  useEffect(() => {
    if (!api) return;
    let alive = true;
    const peers = new Map();
    const rendering = new Set();
    function hydrate(e) {
      if (
        !e.customData?.kmn ||
        !e.fileId ||
        api.getFiles()[e.fileId] ||
        rendering.has(e.fileId)
      )
        return;
      rendering.add(e.fileId);
      renderCard(e.customData.kmn)
        .then((dataURL) => {
          if (alive)
            api.addFiles([
              {
                id: e.fileId,
                dataURL,
                created: Date.now(),
                mimeType: "image/png",
              },
            ]);
        })
        .catch(() => setStatus("Card preview unavailable"))
        .finally(() => rendering.delete(e.fileId));
    }
    Object.values(board.scene).forEach(hydrate);
    function patch(room, changes) {
      if (id !== room) return;
      const map = new Map(elements().map((e) => [e.id, e]));
      for (const e of Object.values(changes)) {
        if (sync.pending[e.id] || sync.inFlight?.[e.id]) continue;
        sync.base[e.id] = e;
        sync.known.set(e.id, stamp(e));
        if (!e.isDeleted && e.groupIds?.some((g) => sync.folded.has(g))) {
          sync.hidden.set(e.id, e);
          map.delete(e.id);
        } else {
          sync.hidden.delete(e.id);
          map.set(e.id, e);
        }
        hydrate(e);
      }
      update(restoreElements(orderScene(map.values()), null));
    }
    sync.apply = patch;
    async function file(room, f) {
      if (room !== id) return;
      sync.files.add(f.id);
      try {
        const response = await fetch(f.dataURL);
        if (!response.ok) throw Error();
        const reader = new FileReader();
        reader.onload = () => {
          if (alive) api.addFiles([{ ...f, dataURL: reader.result }]);
        };
        reader.readAsDataURL(await response.blob());
      } catch {
        setStatus("Image unavailable");
      }
    }
    function cursor(peer, p) {
      peers.set(peer, {
        pointer: { x: p.x, y: p.y, tool: "pointer" },
        username: String(p.name).slice(0, 30),
        selectedElementIds: p.selectedElementIds || {},
        last: Date.now(),
      });
      api.updateScene({ collaborators: new Map(peers) });
    }
    const cleanup = setInterval(() => {
      for (const [k, v] of peers)
        if (Date.now() - v.last > 12000) {
          peers.delete(k);
          api.updateScene({ collaborators: new Map(peers) });
        }
    }, 3000);
    function connect() {
      if (!navigator.onLine) return;
      call("open")
        .then((b) => {
          if (!alive || !navigator.onLine || !socket.connected) return;
          if (b.write !== write) return location.reload();
          sync.ready = true;
          if (b.pages) setPages(b.pages);
          patch(id, b.scene);
          Object.values(b.files).forEach((f) => file(id, f));
          flush();
          if (!sync.busy) setStatus(write ? "Saved" : "View only");
        })
        .catch((e) => {
          if (alive) setStatus(e.message + " • Retry");
        });
    }
    sync.connect = connect;
    function offline() {
      sync.ready = false;
      backup();
      setStatus("Offline");
    }
    function online() {
      if (socket.connected) connect();
      else socket.connect();
    }
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    if (!navigator.onLine || !socket.connected) offline();
    function guard(e) {
      if (sync.busy || sync.retry || Object.keys(sync.pending).length) {
        backup();
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", guard);
    window.addEventListener("pagehide", backup);
    Object.values(board.files).forEach((f) => file(id, f));
    socket
      .on("patch", patch)
      .on("file", file)
      .on("cursor", cursor)
      .on("connect", connect)
      .on("disconnect", offline);
    return () => {
      alive = false;
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", backup);
      clearTimeout(sync.timer);
      backup();
      clearInterval(cleanup);
      window.removeEventListener("beforeunload", guard);
      socket
        .off("patch", patch)
        .off("file", file)
        .off("cursor", cursor)
        .off("connect", connect)
        .off("disconnect", offline);
    };
  }, [api]);
  const [exporting, setExporting] = useState(false);
  async function saveAs(format) {
    setExporting(true);
    try {
      const opts = {
        elements: allElements().filter((e) => !e.isDeleted),
        files: api.getFiles(),
        appState: { ...api.getAppState(), exportBackground: true },
      };
      if (format === "kmn")
        return download(
          new Blob([
            serializeAsJSON(opts.elements, opts.appState, opts.files, "local"),
          ]),
          title + ".kmn",
        );
      const c = await exportToCanvas(opts);
      if (format === "png") return c.toBlob((b) => download(b, title + ".png"));
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({
        orientation: c.width > c.height ? "landscape" : "portrait",
        unit: "pt",
        format: [c.width, c.height],
      });
      pdf.addImage(c, "PNG", 0, 0, c.width, c.height);
      pdf.save(title + ".pdf");
    } catch (e) {
      alert(e.message);
    } finally {
      setExporting(false);
    }
  }
  function insert(dataURL, customData) {
    const fileId = crypto.randomUUID();
    const img = new Image();
    img.onload = () => {
      api.addFiles([
        { id: fileId, dataURL, mimeType: "image/png", created: Date.now() },
      ]);
      const { scrollX, scrollY, width, height, zoom } = api.getAppState();
      const w = img.width,
        h = img.height;
      const props = { fileId, customData, status: "saved" };
      if (card.id)
        update(
          elements().map((e) =>
            e.id === card.id
              ? newElementWith(e, { ...props, width: w, height: h })
              : e,
          ),
          true,
        );
      else
        update(
          [
            ...elements(),
            ...convertToExcalidrawElements([
              {
                type: "image",
                ...props,
                width: w,
                height: h,
                x: (width / zoom.value - w) / 2 - scrollX,
                y: Math.max(80, (height / zoom.value - h) / 2) - scrollY,
              },
            ]),
          ],
          true,
        );
      setCard(null);
    };
    img.src = dataURL;
  }
  useEffect(() => {
    if (!write || !api || card || menu || share || pdf || presenting) return;
    function slash(e) {
      if (
        e.key !== "/" ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target.closest?.(
          "input,textarea,select,[contenteditable=true],[role=dialog]",
        )
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      setMenu(true);
    }
    window.addEventListener("keydown", slash, true);
    return () => window.removeEventListener("keydown", slash, true);
  }, [write, api, card, menu, share, pdf, presenting]);
  async function insertPages(images, progress) {
    const { width, height, scrollX, scrollY, zoom } = api.getAppState();
    const x = width / 2 / zoom.value - scrollX;
    let y = height / 2 / zoom.value - scrollY - images[0].height / 2;
    const pages = [];
    const files = [];
    for (const image of images) {
      progress("Uploading page " + image.page);
      const file = {
        id: crypto.randomUUID(),
        mimeType: "image/jpeg",
        created: Date.now(),
        dataURL: image.dataURL,
      };
      await call("upload", { file });
      sync.files.add(file.id);
      files.push(file);
      pages.push({
        type: "image",
        fileId: file.id,
        status: "saved",
        locked: true,
        x: x - image.width / 2,
        y,
        width: image.width,
        height: image.height,
        customData: { pdfPage: image.page, pdfName: pdf.name },
      });
      y += image.height + 40;
    }
    api.addFiles(files);
    const added = convertToExcalidrawElements(pages);
    update([...elements(), ...added], true);
    api.scrollToContent(added[0], { fitToContent: true });
  }
  async function openFile(f) {
    if (!f) return;
    try {
      if (/\.pdf$/i.test(f.name) || f.type === "application/pdf") {
        setPdf(f);
        return;
      }
      if (f.name.endsWith(".kmn")) {
        if (sync.folded.size)
          throw Error("Expand groups before replacing the page.");
        const scene = await loadFromBlob(f);
        if (!confirm("Replace the current page with this file?")) return;
        api.addFiles(Object.values(scene.files || {}));
        const ids = new Set(scene.elements.map((e) => e.id));
        update(
          [
            ...elements()
              .filter((e) => !ids.has(e.id))
              .map((e) => newElementWith(e, { isDeleted: true })),
            ...scene.elements.map((e) => ({
              ...e,
              version: e.version + 1,
              versionNonce: Date.now() % 2147483647,
            })),
          ],
          true,
        );
        return;
      }
      if (f.size > 1000000) throw Error("Choose a source file up to 1 MB");
      const lang =
        {
          md: "Markdown",
          markdown: "Markdown",
          py: "python",
          cpp: "cpp",
          cc: "cpp",
          h: "cpp",
          hpp: "cpp",
          go: "go",
          java: "java",
        }[f.name.toLowerCase().split(".").pop()] || "javascript";
      setCard({ lang, text: await f.text() });
    } catch (e) {
      alert(e.message);
    }
  }
  function edit() {
    const e = elements().find(
      (x) => api.getAppState().selectedElementIds[x.id] && x.customData?.kmn,
    );
    if (e) setCard({ ...e.customData.kmn, id: e.id });
    else alert("Select an editable card first.");
  }
  const bookmark = board.pages?.find((p) => p.id === board.page)?.navigation?.[
    new URLSearchParams(location.search).get("bookmark")
  ];
  useEffect(() => {
    if (!api || bookmark?.kind !== "bookmark") return;
    const frame = requestAnimationFrame(() => {
      const { width, height } = api.getAppState();
      api.updateScene({
        appState: {
          zoom: { value: bookmark.zoom },
          scrollX: width / 2 / bookmark.zoom - bookmark.x,
          scrollY: height / 2 / bookmark.zoom - bookmark.y,
        },
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [api, bookmark]);
  return (
    <>
      <header className="bar" inert={presenting}>
        <button
          onClick={() => {
            if (!sync.busy && !sync.retry && !Object.keys(sync.pending).length)
              location.assign("/boards");
            else alert("Wait for changes to save.");
          }}
        >
          <Icon name="back" /> Boards
        </button>
        <b>{title}</b>
        <button
          className="saveState"
          disabled={!status.includes("Retry")}
          onClick={() => (sync.ready ? flush() : sync.connect?.())}
        >
          {status === "Saved" && <Icon name="check" size={15} />}
          {status === "Saving…" ? <Loader label="Saving" /> : status}
        </button>
        <span />
        <div className="boardTools">
          <button disabled={!api} onClick={() => present("preview")}>
            <Icon name="play" size={14} /> Present
          </button>
          <button
            aria-label="Pages and contents"
            className="pageTrigger"
            aria-expanded={nav}
            onClick={() => {
              setTimeline(false);
              setComments(false);
              setNav(!nav);
            }}
          >
            <Icon name="diagram" />
            {pages.find((p) => p.id === board.page)?.title || "Pages"}
          </button>
          {write && (
            <button
              onClick={() => {
                setComments(false);
                setNav(false);
                setTimeline(!timeline);
              }}
            >
              History
            </button>
          )}
          <Discussion
            {...{ board, call, api, socket, sync }}
            open={comments}
            show={(v) => {
              setTimeline(false);
              setNav(false);
              setComments(v);
            }}
          />
          {following && (
            <button onClick={() => follow("")}>Stop following</button>
          )}
          {write && (
            <>
              <button
                disabled={!api}
                onClick={() => setMenu(true)}
                aria-label="Insert tools and templates"
              >
                + Insert /
              </button>
              <button onClick={() => setCard({ lang: "Note" })}>
                <Icon name="note" /> Note
              </button>
              <button onClick={() => setCard({ lang: "Markdown" })}>
                <Icon name="markdown" /> Markdown
              </button>
              <button onClick={() => setCard({ lang: "javascript" })}>
                <Icon name="code" /> Code
              </button>
              <button onClick={edit}>
                <Icon name="pen" /> Edit card
              </button>
              <label className="pick">
                <Icon name="upload" /> Import
                <input
                  ref={fileInput}
                  hidden
                  type="file"
                  accept=".pdf,.kmn,.md,.markdown,.cpp,.cc,.hpp,.h,.java,.py,.go,.js,.mjs,.cjs"
                  onChange={(e) => {
                    openFile(e.target.files[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </>
          )}
          <Choice
            label="Export"
            value=""
            options={{
              kmn: "Editable board",
              png: "PNG image",
              pdf: "PDF document",
            }}
            change={saveAs}
          />
          {theme}
        </div>
        <button
          className="primary collaborate"
          onClick={() => {
            setReset(false);
            setCopy("");
            setShare(true);
          }}
        >
          <Icon name="people" /> Collaborate · {people.length}
        </button>
      </header>
      {warning && (
        <button className="recoveryNotice" onClick={() => warn("")}>
          {warning} ×
        </button>
      )}
      {timeline && (
        <History
          {...{ call, board, sync, pages }}
          close={() => setTimeline(false)}
        />
      )}
      {nav && api && (
        <Navigation
          {...{ api, board, pages, library, call, sync, update, allElements }}
          close={() => setNav(false)}
        />
      )}
      {api &&
        !presenting &&
        session.active &&
        session.active.id !== socket.id && (
          <button className="joinShow" onClick={() => present("watch")}>
            Join {session.active.name}’s presentation
          </button>
        )}
      {api && presenting && (
        <Presentation {...{ api, socket, board, session, allElements }} />
      )}
      <div className="stage" inert={presenting}>
        {(!api || exporting) && (
          <div className="waitScreen">
            <Loader label={exporting ? "Preparing export" : "Opening canvas"} />
          </div>
        )}
        <Excalidraw
          excalidrawAPI={setApi}
          theme={dark ? "dark" : "light"}
          viewModeEnabled={!write || presenting}
          initialData={{
            elements: initialElements,
            libraryItems: board.components || [],
            scrollToContent: !bookmark,
          }}
          onLibraryChange={persistLibrary}
          onChange={changed}
          onPointerUpdate={({ pointer }) =>
            socket.volatile.emit("cursor", {
              ...pointer,
              name: board.name,
              selectedElementIds: api?.getAppState().selectedElementIds,
            })
          }
        />
      </div>
      {menu && (
        <InsertMenu
          request={request}
          choose={setCard}
          close={() => setMenu(false)}
          pdf={() => fileInput.current?.click()}
        />
      )}
      {pdf && (
        <PdfImport file={pdf} close={() => setPdf(null)} insert={insertPages} />
      )}
      {card && (
        <Card
          request={request}
          initial={card}
          close={() => setCard(null)}
          insert={insert}
        />
      )}
      {share && (
        <div className="veil">
          <section
            className="sharePanel"
            role="dialog"
            aria-label="Collaborate"
          >
            <h2>Collaborate</h2>
            <p>
              Online now ·{" "}
              {people
                .map((p) => p.name + (p.id === socket.id ? " (you)" : ""))
                .join(", ")}
            </p>
            {people
              .filter((p) => p.id !== socket.id && p.page === board.page)
              .map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    follow(p.id);
                    setShare(false);
                  }}
                >
                  Follow {p.name}
                </button>
              ))}
            {links ? (
              <>
                <p>
                  Send a link to a collaborator. They’ll sign in with Google and
                  join this board live.
                </p>
                <Access call={call} />
                {Object.entries(links).map(([role, k]) => {
                  const url =
                    location.origin +
                    "/boards/" +
                    id +
                    (board.page === "main" ? "" : "?page=" + board.page) +
                    "#key=" +
                    k;
                  return (
                    <div key={role} className="invite">
                      <b>{role === "editor" ? "Can edit" : "View only"}</b>
                      <input
                        readOnly
                        value={url}
                        aria-label={role + " link"}
                        onFocus={(e) => e.target.select()}
                      />
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(url);
                            setCopy(role);
                          } catch {
                            setCopy("manual");
                          }
                        }}
                      >
                        {copy === role ? "Copied ✓" : "Copy " + role + " link"}
                      </button>
                    </div>
                  );
                })}
                {copy === "manual" && (
                  <p>Select the link and copy it manually.</p>
                )}
              </>
            ) : (
              <p>
                {write
                  ? "You can edit this board."
                  : board.comment
                    ? "You can comment on objects."
                    : "You have view-only access."}{" "}
                Ask the owner for invitation links.
              </p>
            )}
            <div className="shareActions">
              {links && (
                <button
                  onClick={() => (reset ? call("revoke") : setReset(true))}
                >
                  {reset ? "Confirm reset of both links" : "Reset links"}
                </button>
              )}
              <button className="primary" onClick={() => setShare(false)}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
