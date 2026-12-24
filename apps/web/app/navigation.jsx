import { useEffect, useState, useRef } from "react";
import {
  convertToExcalidrawElements,
  getCommonBounds,
  newElementWith,
} from "@excalidraw/excalidraw";
import Choice from "./choice";
import { Loader } from "./loader";

function viewport(api) {
  const { width, height, scrollX, scrollY, zoom } = api.getAppState();
  return {
    x: width / (2 * zoom.value) - scrollX,
    y: height / (2 * zoom.value) - scrollY,
    zoom: zoom.value,
  };
}
function focus(api, { x, y, zoom }) {
  const { width, height } = api.getAppState();
  api.updateScene({
    appState: {
      scrollX: width / (2 * zoom) - x,
      scrollY: height / (2 * zoom) - y,
      zoom: { value: zoom },
    },
  });
}
function Overview({ items, api }) {
  const drag = useRef(null);
  const { width, height, scrollX, scrollY, zoom } = api.getAppState();
  const [a, b, c, d] = items.length ? getCommonBounds(items) : [0, 0, 0, 0];
  const wide = width / zoom.value,
    high = height / zoom.value;
  const x = Math.min(-scrollX, a),
    y = Math.min(-scrollY, b);
  const w = Math.max(1, Math.max(wide - scrollX, c) - x),
    h = Math.max(1, Math.max(high - scrollY, d) - y);
  function pan(e) {
    if (drag.current?.id !== e.pointerId) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      drag.current.inverse,
    );
    focus(api, { x: point.x, y: point.y, zoom: zoom.value });
  }
  return (
    <svg
      className="overview"
      viewBox={[x - 10, y - 10, w + 20, h + 20].join(" ")}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        const map = e.currentTarget;
        // Keep a fixed coordinate system while the viewport changes the viewBox.
        drag.current = {
          id: e.pointerId,
          inverse: map.getScreenCTM().inverse(),
        };
        map.setPointerCapture(e.pointerId);
        pan(e);
      }}
      onPointerMove={pan}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      aria-description="Click or drag to navigate. Use arrow keys to pan."
      aria-label="Minimap"
      role="application"
      tabIndex={0}
      onKeyDown={(e) => {
        const delta = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        }[e.key];
        if (delta) {
          e.preventDefault();
          e.stopPropagation();
          const p = viewport(api);
          focus(api, {
            ...p,
            x: p.x + (delta[0] * wide) / 3,
            y: p.y + (delta[1] * high) / 3,
          });
        }
      }}
    >
      {items.map((item) => (
        <rect
          key={item.id}
          x={item.x}
          y={item.y}
          width={Math.max(item.width, w / 220)}
          height={Math.max(item.height, h / 160)}
          fill={item.type === "frame" ? "#c0a4e940" : "#73507c"}
          stroke="#734a79"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <rect
        x={-scrollX}
        y={-scrollY}
        width={wide}
        height={high}
        stroke="#cb8300"
        fill="#ffd46024"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
const names = {
  newPage: "New page",
  renamePage: "Rename page",
  bookmark: "Bookmark view",
  boardLink: "Link board",
  frame: "New frame",
  section: "New section",
  group: "Group selection",
  rename: "Rename",
};
export default function Navigation({
  api,
  board,
  pages,
  library,
  call,
  close,
  sync,
  update,
  allElements,
}) {
  const [form, setForm] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [, redraw] = useState(0);
  const panel = useRef(null);
  useEffect(() => {
    let frame;
    const off = api.onChange(() => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = null;
          redraw((v) => v + 1);
        });
    });
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, [api]);
  const current = pages.find((p) => p.id === board.page);
  const items = api.getSceneElements();
  const groups = new Map();
  for (const e of allElements()) {
    if (e.isDeleted) continue;
    for (const g of e.groupIds || []) {
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(e);
    }
  }
  const destinations = library.filter((b) => b.id !== board.id);
  function safe() {
    if (sync.busy || sync.retry || Object.keys(sync.pending).length) {
      setError("Wait for the current page to save.");
      return false;
    }
    return true;
  }
  function jump(page, anchor) {
    if (!safe()) return;
    const url = new URL(location.href);
    if (page === "main") url.searchParams.delete("page");
    else url.searchParams.set("page", page);
    if (anchor) url.searchParams.set("bookmark", anchor);
    else url.searchParams.delete("bookmark");
    location.assign(url.href);
  }
  function begin(action, item) {
    setError("");
    const target = destinations[0];
    const title =
      action === "renamePage"
        ? current.title
        : action === "rename"
          ? item.name
          : action === "boardLink"
            ? target?.title
            : action === "newPage"
              ? "Page " + (pages.length + 1)
              : "";
    setForm({ action, item, title: title || "", target: target?.id });
  }
  function modify(action, title) {
    const selected = api.getAppState().selectedElementIds;
    const selection = items.filter((e) => selected[e.id] && e.type !== "frame");
    if (action === "rename") {
      update(
        api
          .getSceneElementsIncludingDeleted()
          .map((e) =>
            e.id === form.item.id ? newElementWith(e, { name: title }) : e,
          ),
        true,
      );
      return;
    }
    if (action === "group") {
      if (selection.length < 2)
        throw Error("Select at least two objects on the canvas first.");
      const group = crypto.randomUUID();
      update(
        api.getSceneElementsIncludingDeleted().map((e) =>
          selection.includes(e)
            ? newElementWith(e, {
                groupIds: [...e.groupIds, group],
                customData: {
                  ...e.customData,
                  groupNames: { ...e.customData?.groupNames, [group]: title },
                },
              })
            : e,
        ),
        true,
      );
      return;
    }
    const center = viewport(api);
    const [left, top, right, bottom] = selection.length
      ? getCommonBounds(selection)
      : [center.x - 230, center.y - 145, center.x + 230, center.y + 145];
    const [frame] = convertToExcalidrawElements([
      {
        type: "frame",
        children: [],
        name: title,
        x: left - 28,
        y: top - 28,
        width: right - left + 56,
        height: bottom - top + 56,
        customData: { section: action === "section" },
      },
    ]);
    const scene = api
      .getSceneElementsIncludingDeleted()
      .map((e) =>
        selection.includes(e) ? newElementWith(e, { frameId: frame.id }) : e,
      );
    update([...scene, frame], true);
  }
  async function perform(action, params) {
    setError("");
    setBusy(true);
    try {
      if (["frame", "section", "group", "rename"].includes(action))
        modify(action, params.title);
      else {
        if (action === "newPage" && !safe()) return;
        const result = await call(action, params);
        if (action === "newPage") jump(result.id);
        if (action === "removeEntry") {
          const url = new URL(location.href);
          if (url.searchParams.get("bookmark") === params.entry) {
            url.searchParams.delete("bookmark");
            history.replaceState(null, "", url);
          }
        }
      }
      setForm(null);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function collapse(g) {
    const folded = sync.folded;
    const all = allElements();
    if (folded.has(g)) folded.delete(g);
    else folded.add(g);
    sync.hidden.clear();
    const show = [];
    for (const e of all) {
      if (!e.isDeleted && e.groupIds?.some((id) => folded.has(id)))
        sync.hidden.set(e.id, e);
      else show.push(e);
    }
    update(show);
    redraw((v) => v + 1);
  }
  function visit(e) {
    api.scrollToContent(e, {
      fitToContent: true,
      animate: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    if (innerWidth < 720) close();
  }
  return (
    <aside
      ref={panel}
      className="navigator"
      aria-label="Canvas navigation"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") form ? setForm(null) : close();
      }}
    >
      <div className="navHead">
        <strong>Table of contents</strong>
        <button aria-label="Close contents" onClick={close}>
          ×
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {form ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            perform(form.action, {
              title: form.title.trim(),
              target: form.target,
              viewport: viewport(api),
            });
          }}
        >
          <h3>{names[form.action]}</h3>
          {form.action === "boardLink" && (
            <Choice
              label="Destination board"
              options={Object.fromEntries(
                destinations.map((b) => [b.id, b.title]),
              )}
              value={form.target}
              change={(v) =>
                setForm({
                  ...form,
                  target: v,
                  title: destinations.find((b) => b.id === v).title,
                })
              }
            />
          )}
          <label>
            Name
            <input
              autoFocus
              onFocus={(e) => e.target.select()}
              required
              maxLength={100}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <div className="navActions">
            <button type="button" disabled={busy} onClick={() => setForm(null)}>
              Cancel
            </button>
            <button className="primary" disabled={!form.title.trim() || busy}>
              {busy ? <Loader label="Saving" /> : "Save"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <Overview items={items} api={api} />
          <div className="navActions">
            <button
              onClick={() => api.scrollToContent(items, { fitToContent: true })}
              disabled={!items.length}
            >
              Fit page
            </button>
            <button onClick={() => focus(api, { x: 0, y: 0, zoom: 1 })}>
              Origin
            </button>
          </div>
          <h3>Pages</h3>
          {pages.map((p) => (
            <div key={p.id}>
              <button
                className="navRow"
                aria-current={p.id === board.page ? "page" : undefined}
                onClick={() => p.id !== board.page && jump(p.id)}
              >
                {p.title}
              </button>
              {Object.entries(p.navigation || {}).map(([id, v]) => {
                const target = destinations.find((b) => b.id === v.target);
                const link = v.kind === "link";
                return (
                  <div className="navLine" key={id}>
                    <button
                      className="navRow"
                      onClick={() => {
                        if (link) {
                          if (safe())
                            location.assign(
                              "/boards/" +
                                v.target +
                                (target?.key
                                  ? "#key=" + encodeURIComponent(target.key)
                                  : ""),
                            );
                        } else if (p.id === board.page) {
                          const url = new URL(location.href);
                          url.searchParams.set("bookmark", id);
                          history.replaceState(null, "", url);
                          focus(api, v);
                          if (innerWidth < 720) close();
                        } else jump(p.id, id);
                      }}
                    >
                      {link ? "↗ " : "⌖ "}
                      {v.title}
                    </button>
                    {board.write && p.id === board.page && (
                      <button
                        aria-label={"Remove " + v.title}
                        onClick={() => perform("removeEntry", { entry: id })}
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {board.write && (
            <div className="navActions">
              {["newPage", "renamePage", "bookmark", "boardLink"].map((a) => (
                <button
                  key={a}
                  disabled={a === "boardLink" && !destinations.length}
                  onClick={() => begin(a)}
                >
                  {names[a]}
                </button>
              ))}
            </div>
          )}
          <h3>Frames & sections</h3>
          {items
            .filter((e) => e.type === "frame")
            .map((e, i) => (
              <div className="navLine" key={e.id}>
                <button className="navRow" onClick={() => visit(e)}>
                  {e.customData?.section ? "§ " : "▣ "}
                  {e.name || "Frame " + (i + 1)}
                </button>
                {board.write && (
                  <button onClick={() => begin("rename", e)}>Rename</button>
                )}
              </div>
            ))}
          {board.write && (
            <>
              <p>
                Select objects to enclose them, or start with an empty frame.
              </p>
              <div className="navActions">
                <button onClick={() => begin("frame")}>New frame</button>
                <button onClick={() => begin("section")}>New section</button>
              </div>
            </>
          )}
          <h3>Groups</h3>
          {Array.from(groups, ([id, list], i) => (
            <div key={id} className="navLine">
              <button className="navRow" onClick={() => visit(list)}>
                {list[0].customData?.groupNames?.[id] || "Group " + (i + 1)}
              </button>
              <button onClick={() => collapse(id)}>
                {sync.folded.has(id) ? "Expand" : "Collapse"}
              </button>
            </div>
          ))}
          {board.write && (
            <button onClick={() => begin("group")}>Group selection</button>
          )}
        </>
      )}
    </aside>
  );
}
