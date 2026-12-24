import { useEffect, useState, useRef, useMemo } from "react";
import { exportToCanvas, hashElementsVersion } from "@excalidraw/excalidraw";
import { Icon } from "./brand";
import { Loader } from "./loader";

export function usePresentation(socket, api) {
  const [active, setActive] = useState(null);
  const [mode, setMode] = useState("");
  useEffect(() => {
    if (!api) return;
    function change(next) {
      setActive(next);
      if (!next) setMode((old) => (old === "watch" ? "" : old));
    }
    function left(id) {
      setActive((old) => (old?.id === id ? null : old));
    }
    function read() {
      if (socket.connected)
        socket.timeout(5000).emit("presentation", null, (err, data) => {
          if (!err) change(data?.active || null);
        });
    }
    function disconnected() {
      change(null);
    }
    read();
    socket
      .on("presentation", change)
      .on("departed", left)
      .on("disconnect", disconnected);
    return () => {
      socket
        .off("presentation", change)
        .off("departed", left)
        .off("disconnect", disconnected);
    };
  }, [api, socket]);
  useEffect(() => {
    if (mode === "watch" && !active) setMode("");
  }, [mode, active]);
  return { active, setActive, mode, setMode };
}

// Only keep the current slide and its neighbors. Rendering a slide never
// changes the whiteboard viewport, undo stack or selection.
function useDeck(api, allElements, title) {
  const [epoch, refresh] = useState(0);
  useEffect(() => {
    let previous;
    function check() {
      const signature =
        hashElementsVersion(api.getSceneElements()) +
        ":" +
        Object.keys(api.getFiles()).length;
      if (previous !== undefined && signature !== previous)
        refresh((n) => n + 1);
      previous = signature;
    }
    check();
    const timer = setInterval(check, 600);
    return () => clearInterval(timer);
  }, [api]);
  return useMemo(() => {
    const elements = allElements().filter((e) => !e.isDeleted);
    const frames = elements.filter((e) => e.type === "frame");
    const slides = frames.length
      ? frames.map((frame, i) => ({
          id: frame.id,
          title: frame.name || "Frame " + (i + 1),
          frame,
        }))
      : [{ id: "whole-page", title }];
    const cache = new Map();
    function render(slide) {
      if (!cache.has(slide.id)) {
        const frame = slide.frame;
        const selected = frame
          ? elements.filter(
              (e) =>
                e.id === frame.id ||
                e.frameId === frame.id ||
                (!e.frameId && e.type !== "frame"),
            )
          : elements;
        const result = exportToCanvas({
          elements: selected,
          files: api.getFiles(),
          exportingFrame: frame || null,
          appState: {
            ...api.getAppState(),
            exportBackground: true,
            exportWithDarkMode: false,
            exportEmbedScene: false,
          },
          exportPadding: frame ? 0 : 30,
          maxWidthOrHeight: 1920,
        });
        cache.set(slide.id, result);
      }
      return cache.get(slide.id);
    }
    return {
      slides,
      render,
      empty: !elements.length,
      limit(i) {
        const keep = slides.slice(Math.max(0, i - 1), i + 2);
        for (const id of cache.keys())
          if (!keep.some((s) => s.id === id)) cache.delete(id);
      },
    };
  }, [api, title, epoch]);
}

export default function Presentation({
  api,
  socket,
  board,
  session,
  allElements,
}) {
  const { mode, setMode, active, setActive } = session;
  const watching = mode === "watch";
  const live = !!active && active.id === socket.id;
  const deck = useDeck(api, allElements, board.title);
  const [chosen, choose] = useState(null),
    [laser, toggle] = useState(false),
    [outline, list] = useState(false);
  const [error, fail] = useState(""),
    [busy, loading] = useState(true),
    [full, screen] = useState(false);
  const root = useRef(),
    stage = useRef(),
    dot = useRef(),
    trigger = useRef(),
    direction = useRef(1);
  const desired = watching ? active?.slide : chosen;
  const found = deck.slides.findIndex((s) => s.id === desired);
  const index = Math.max(0, found);
  const slide = deck.slides[index];
  const missing = watching && found < 0;
  function broadcast(id) {
    if (!socket.connected) {
      fail("Reconnect to present live.");
      return;
    }
    socket.timeout(5000).emit("presentation", id, (err, data) => {
      if (err || data?.error) {
        fail(data?.error || "Presentation connection lost.");
        return;
      }
      setActive(data.active);
    });
  }
  function exit() {
    if (!watching && socket.connected && board.write && (!active || live))
      broadcast(false);
    if (document.fullscreenElement === root.current)
      document.exitFullscreen().catch(() => {});
    setMode("");
  }
  function move(to) {
    if (watching || !deck.slides[to]) return;
    direction.current = to >= index ? 1 : -1;
    choose(deck.slides[to].id);
    list(false);
    fail("");
  }
  // Follow the latest local selection even if Go live was acknowledged
  // after the presenter advanced, or another editor removed a frame.
  useEffect(() => {
    if (live && !watching && (deck.empty || active.slide !== slide.id))
      broadcast(deck.empty ? false : slide.id);
  }, [live, watching, deck.empty, slide.id]);
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.current.requestFullscreen();
    } catch {
      fail("Full screen is unavailable in this browser.");
    }
  }
  useEffect(() => {
    const prev = document.activeElement;
    trigger.current.focus();
    function resized() {
      screen(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", resized);
    return () => {
      document.removeEventListener("fullscreenchange", resized);
      prev?.focus();
    };
  }, []);
  useEffect(() => {
    function key(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Tab") {
        const controls = root.current.querySelectorAll("button:not(:disabled)");
        const first = controls[0],
          last = controls[controls.length - 1];
        if (e.shiftKey && e.target === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && e.target === last) {
          e.preventDefault();
          first.focus();
        }
        e.stopPropagation();
        return;
      }
      if (e.key === "Enter" && e.target.tagName === "BUTTON") {
        e.stopPropagation();
        return;
      }
      e.stopPropagation();
      if (e.key === "Escape") {
        if (outline) list(false);
        else exit();
      } else if (e.key.toLowerCase() === "f") fullscreen();
      else if (!watching) {
        if (["ArrowRight", "PageDown", " "].includes(e.key)) move(index + 1);
        if (["ArrowLeft", "PageUp"].includes(e.key)) move(index - 1);
        if (e.key === "Home") move(0);
        if (e.key === "End") move(deck.slides.length - 1);
        if (e.key.toLowerCase() === "l") toggle(!laser);
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  useEffect(() => {
    let current = true,
      timer;
    const host = stage.current;
    dot.current.hidden = true;
    if (missing || deck.empty) {
      host.replaceChildren();
      loading(false);
      return;
    }
    loading(true);
    deck.limit(index);
    deck
      .render(slide)
      .then((canvas) => {
        if (!current) return;
        const previous = host.firstChild;
        host.replaceChildren(canvas);
        host.style.aspectRatio = canvas.width + "/" + canvas.height;
        host.style.setProperty("--ratio", canvas.width / canvas.height);
        loading(false);
        if (
          previous !== canvas &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          canvas.animate(
            [
              {
                opacity: 0.3,
                transform:
                  "translateX(" + direction.current * 20 + "px) scale(.985)",
              },
              { opacity: 1, transform: "none" },
            ],
            { duration: 300, easing: "cubic-bezier(.2,.75,.2,1)" },
          );
        const next = deck.slides[index + direction.current];
        if (next)
          timer = setTimeout(() => deck.render(next).catch(() => {}), 200);
      })
      .catch(() => {
        if (current) {
          loading(false);
          host.replaceChildren();
          fail("Slide could not be rendered.");
        }
      });
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [deck, index, missing, slide]);
  useEffect(() => {
    const host = stage.current,
      spot = dot.current;
    let frame, timeout;
    function display(p) {
      clearTimeout(timeout);
      spot.hidden = !p;
      if (!p) return;
      spot.style.left = 100 * p.x + "%";
      spot.style.top = 100 * p.y + "%";
      timeout = setTimeout(() => {
        spot.hidden = true;
      }, 2000);
    }
    function receive(sid, id, p) {
      if (watching && sid === active?.id && slide.id === id) display(p);
    }
    function point(e) {
      if (!laser || watching) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = host.getBoundingClientRect();
        const p =
          e.type === "pointerleave"
            ? null
            : {
                x: (e.clientX - box.left) / box.width,
                y: (e.clientY - box.top) / box.height,
              };
        display(p);
        if (live) socket.volatile.emit("laser", p);
      });
    }
    socket.on("laser", receive);
    host.addEventListener("pointermove", point);
    host.addEventListener("pointerdown", point);
    host.addEventListener("pointerleave", point);
    return () => {
      socket.off("laser", receive);
      host.removeEventListener("pointermove", point);
      host.removeEventListener("pointerdown", point);
      host.removeEventListener("pointerleave", point);
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      spot.hidden = true;
      if (laser && live) socket.volatile.emit("laser", null);
    };
  }, [laser, live, watching, socket, active?.id, slide.id]);
  return (
    <div
      className="showroom"
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Presentation"
    >
      <div className="showTop">
        <span className={live || watching ? "liveBadge" : "previewBadge"}>
          {watching ? "Following " + active?.name : live ? "● Live" : "Preview"}
        </span>
        <strong aria-live="polite">
          {missing ? "Waiting for presenter" : slide.title}
        </strong>
        {!watching && board.write && !deck.empty && (
          <button
            className="cast"
            onClick={() => broadcast(live ? false : slide.id)}
          >
            {live ? "Stop sharing" : "Go live"}
          </button>
        )}
        <button ref={trigger} onClick={exit}>
          Exit
        </button>
      </div>
      <div className="showArea">
        <div className="slideBox">
          <div
            ref={stage}
            role="img"
            aria-label={slide.title}
            className={laser ? "slideImage laserOn" : "slideImage"}
          />
          <i ref={dot} hidden className="laserDot" />
        </div>
        {busy && <Loader label="Preparing slide" />}
        {deck.empty && (
          <p>
            Draw on this page or add a frame in Pages and contents to get
            started.
          </p>
        )}
        {missing && <p>Waiting for the shared frame…</p>}
        {error && (
          <button className="showError" onClick={() => fail("")}>
            {error} ×
          </button>
        )}
      </div>
      <div className="showControls">
        {!watching && (
          <>
            <button onClick={() => list(!outline)} aria-expanded={outline}>
              Slides
            </button>
            <button
              aria-label="Previous slide"
              disabled={!index}
              onClick={() => move(index - 1)}
            >
              <Icon name="back" />
            </button>
          </>
        )}
        <span>
          {index + 1} / {deck.slides.length}
        </span>
        {!watching && (
          <>
            <button
              aria-label="Next slide"
              disabled={index === deck.slides.length - 1}
              onClick={() => move(index + 1)}
            >
              <Icon name="arrow" />
            </button>
            <button
              title="Laser (L)"
              aria-pressed={laser}
              onClick={() => toggle(!laser)}
            >
              Laser
            </button>
          </>
        )}
        <button
          aria-label={full ? "Exit fullscreen" : "Fullscreen"}
          title="Fullscreen (F)"
          onClick={fullscreen}
        >
          ⛶
        </button>
      </div>
      {outline && (
        <div className="slideList">
          {deck.slides.map((s, i) => (
            <button
              key={s.id}
              aria-current={index === i ? "step" : undefined}
              onClick={() => move(i)}
            >
              {i + 1} · {s.title}
            </button>
          ))}
        </div>
      )}
      <div
        className="showProgress"
        style={{ width: (100 * (index + 1)) / deck.slides.length + "%" }}
      />
    </div>
  );
}
