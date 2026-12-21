import { useRef, useState } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import hljs from "highlight.js";
import "highlight.js/styles/github.css";
import { toPng } from "html-to-image";
export default function Card({ initial, close, insert, renderOnly }) {
  const [data, set] = useState({
    text: "",
    size: 18,
    color: "#24253c",
    font: "Arial",
    weight: 400,
    marks: [],
    ...initial,
  });
  const input = useRef(null),
    preview = useRef(null);
  const { text, lang, size, color, font, weight, marks } = data;
  function field(key, value) {
    set({ ...data, [key]: value });
  }
  function mark(style) {
    const { selectionStart: start, selectionEnd: end } = input.current;
    if (start === end) set({ ...data, ...style });
    else field("marks", [...marks, { start, end, style }]);
  }
  function note() {
    const points = [
      ...new Set([0, text.length, ...marks.flatMap((m) => [m.start, m.end])]),
    ].sort((a, b) => a - b);
    return points.slice(1).map((end, i) => (
      <span
        key={i}
        style={Object.assign(
          {},
          ...marks
            .filter((m) => m.start <= points[i] && m.end >= end)
            .map((m) => m.style),
        )}
      >
        {text.slice(points[i], end)}
      </span>
    ));
  }
  const content = (
    <div
      className="preview"
      ref={preview}
      style={{
        fontFamily: font,
        fontSize: size,
        color,
        fontWeight: data.fontWeight || weight,
        fontStyle: data.fontStyle,
        textDecoration: data.textDecoration,
        backgroundColor: data.backgroundColor || "#ffffff",
      }}
    >
      {lang === "Note" ? (
        <div style={{ whiteSpace: "pre-wrap" }}>{note()}</div>
      ) : lang === "Markdown" ? (
        <Markdown remarkPlugins={[gfm]} skipHtml disallowedElements={["img"]}>
          {text}
        </Markdown>
      ) : (
        <>
          <small>{lang}</small>
          <pre
            dangerouslySetInnerHTML={{
              __html: hljs.highlight(text, { language: lang }).value,
            }}
          />
        </>
      )}
    </div>
  );
  if (renderOnly) return content;
  return (
    <div className="veil">
      <section className="cardEditor">
        <div className="row">
          <select value={lang} onChange={(e) => field("lang", e.target.value)}>
            {[
              "Note",
              "Markdown",
              "cpp",
              "java",
              "python",
              "go",
              "javascript",
            ].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
          <button onClick={close}>Cancel</button>
          <button
            className="primary"
            disabled={!text.trim()}
            onClick={async () => {
              try {
                if (preview.current.offsetHeight > 8000)
                  throw Error("Split long content into smaller cards");
                insert(
                  await toPng(preview.current, {
                    pixelRatio: 1,
                    skipFonts: true,
                  }),
                  {
                    kmn: { ...data, previewWidth: preview.current.offsetWidth },
                  },
                );
              } catch (e) {
                alert(e.message);
              }
            }}
          >
            Save card
          </button>
        </div>
        {lang === "Note" && (
          <div className="row">
            <select
              aria-label="Font"
              value={font}
              onChange={(e) => field("font", e.target.value)}
            >
              {["Arial", "Georgia", "Courier New", "Verdana"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <input
              aria-label="Size"
              type="number"
              min="8"
              max="96"
              value={size}
              onChange={(e) => field("size", Number(e.target.value))}
            />
            <select
              aria-label="Weight"
              value={weight}
              onChange={(e) => field("weight", Number(e.target.value))}
            >
              {[300, 400, 500, 600, 700, 900].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <label>
              Ink{" "}
              <input
                type="color"
                value={color}
                onChange={(e) => mark({ color: e.target.value })}
              />
            </label>
            <label>
              Highlight{" "}
              <input
                type="color"
                defaultValue="#fff097"
                onChange={(e) => mark({ backgroundColor: e.target.value })}
              />
            </label>
            <button onClick={() => mark({ fontWeight: 700 })}>Bold</button>
            <button onClick={() => mark({ fontStyle: "italic" })}>
              Italic
            </button>
            <button onClick={() => mark({ textDecoration: "underline" })}>
              Underline
            </button>
            <button
              onClick={() =>
                set({
                  lang,
                  text,
                  marks: [],
                  font: "Arial",
                  weight: 400,
                  size: 18,
                  color: "#24253c",
                })
              }
            >
              Clear
            </button>
          </div>
        )}
        <textarea
          ref={input}
          autoFocus
          value={text}
          placeholder="Write or paste here…"
          onChange={(e) => field("text", e.target.value)}
        />
        {content}{" "}
      </section>
    </div>
  );
}

import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
export async function renderCard(initial) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-12000px;top:0;pointer-events:none";
  host.style.width = Math.min(1000, Number(initial.previewWidth) || 700) + "px";
  document.body.append(host);
  const root = createRoot(host);
  try {
    await Promise.resolve();
    flushSync(() => root.render(<Card initial={initial} renderOnly />));
    return await toPng(host.firstChild, { pixelRatio: 1, skipFonts: true });
  } finally {
    root.unmount();
    host.remove();
  }
}
