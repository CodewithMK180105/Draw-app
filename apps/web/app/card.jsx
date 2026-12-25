import { MarkdownBlock, snapshot } from "./document";
import { asCard, colors, equation, Structured, types } from "./notes";
import { Loader } from "./loader";
import Choice from "./choice";
import CodeMirror from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { cpp } from "@codemirror/lang-cpp";
import { go } from "@codemirror/lang-go";
import { java } from "@codemirror/lang-java";
import { python } from "@codemirror/lang-python";
import { indentUnit } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
const languages = { javascript, cpp, java, python, go };
const labels = {
  Note: "Note",
  Markdown: "Markdown",
  ...types,
  cpp: "C++",
  java: "Java",
  python: "Python",
  go: "Go",
  javascript: "JavaScript",
};
import { useRef, useState } from "react";
import Markdown from "react-markdown";
import gfm from "remark-gfm";
import hljs from "highlight.js";
import "highlight.js/styles/github.css";

export default function Card({ initial, close, insert, renderOnly, request }) {
  const [data, set] = useState({
    text: "",
    size: languages[initial.lang] ? 15 : 18,
    color: "#24253c",
    font: "Arial",
    weight: 400,
    marks: [],
    ...initial,
  });
  const [pending, setPending] = useState(false);
  const input = useRef(null),
    preview = useRef(null);
  const {
    text,
    lang,
    size,
    color,
    font,
    weight,
    marks,
    spaces = 4,
    codeFont = "Consolas",
  } = data;
  const code = Object.hasOwn(languages, lang);
  const face = code ? codeFont + ", monospace" : font;
  const [error, setError] = useState("");
  const [template, setTemplate] = useState(null);
  const [notice, setNotice] = useState("");
  const structured = lang === "Table" || lang === "Checklist";
  const math = lang === "Equation" ? equation(text) : null;
  const sticky = lang === "Sticky";
  const disabled = pending || !text.trim() || !!math?.error;
  function switchType(next, source = data) {
    try {
      set(asCard(source, next));
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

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
      className={code ? "preview snippet" : "preview " + lang}
      ref={renderOnly ? renderOnly : preview}
      style={{
        fontFamily: face,
        tabSize: spaces,
        fontSize: size,
        color,
        fontWeight: data.fontWeight || weight,
        fontStyle: data.fontStyle,
        textDecoration: data.textDecoration,
        backgroundColor: sticky
          ? data.paper || colors[0]
          : data.backgroundColor || "#ffffff",
      }}
    >
      {structured ? (
        <Structured data={data} />
      ) : math ? (
        math.error ? (
          <p role="alert">{math.error}</p>
        ) : (
          <div dangerouslySetInnerHTML={{ __html: math.html || "" }} />
        )
      ) : sticky ? (
        <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>
      ) : lang === "Note" ? (
        <div style={{ whiteSpace: "pre-wrap" }}>{note()}</div>
      ) : lang === "Markdown" ? (
        <Markdown
          components={{ pre: MarkdownBlock }}
          remarkPlugins={[gfm]}
          skipHtml
          disallowedElements={["img"]}
        >
          {text}
        </Markdown>
      ) : (
        <>
          <small>{labels[lang]}</small>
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
          <Choice
            label="Language"
            value={lang}
            options={labels}
            change={(v) => switchType(v)}
          />
          <span style={{ flex: 1 }} />
          <button disabled={disabled} onClick={() => setTemplate("")}>
            Save as template
          </button>
          <button disabled={pending} onClick={close}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={disabled}
            onClick={async () => {
              try {
                setPending(true);
                setError("");
                const node = preview.current;
                if (new TextEncoder().encode(text).length > 1000000)
                  throw Error("Cards support up to 1 MB of text.");
                const image = await snapshot(node);
                insert(image, {
                  kmn: {
                    ...data,
                    id: undefined,
                    previewWidth: preview.current.offsetWidth,
                  },
                });
              } catch (e) {
                setPending(false);
                setError(e.message);
              }
            }}
          >
            {pending ? <Loader label="Rendering" /> : "Save card"}
          </button>
        </div>
        {template !== null && (
          <form
            className="row"
            onSubmit={async (e) => {
              e.preventDefault();
              setPending(true);
              setError("");
              try {
                await request("saveTemplate", { title: template, card: data });
                setTemplate(null);
                setNotice("Saved to your Insert menu.");
              } catch (e) {
                setError(e.message);
              } finally {
                setPending(false);
              }
            }}
          >
            <input
              autoFocus
              placeholder="Template name"
              aria-label="Template name"
              maxLength={80}
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            />
            <button disabled={disabled || !template.trim()}>
              Save template
            </button>
            <button type="button" onClick={() => setTemplate(null)}>
              Dismiss
            </button>
          </form>
        )}
        {notice && <p role="status">{notice}</p>}
        {sticky && (
          <div className="row">
            {colors.map((c, i) => (
              <button
                key={c}
                aria-pressed={(data.paper || colors[0]) === c}
                aria-label={["Yellow", "Peach", "Mint", "Blue", "Lavender"][i]}
                style={{ background: c, color: "#351832", width: 36 }}
                onClick={() => field("paper", c)}
              >
                {(data.paper || colors[0]) === c ? "✓" : ""}
              </button>
            ))}
          </div>
        )}
        <div className="row">
          <Choice
            label="Font"
            value={code ? codeFont : font}
            change={(v) => field(code ? "codeFont" : "font", v)}
            options={Object.fromEntries(
              (code
                ? ["Consolas", "Courier New", "Lucida Console", "monospace"]
                : [
                    "Arial",
                    "Georgia",
                    "Courier New",
                    "Verdana",
                    "Times New Roman",
                  ]
              ).map((v) => [v, v]),
            )}
          />
          <Choice
            label="Weight"
            value={weight}
            options={{
              300: "Light",
              400: "Regular",
              500: "Medium",
              600: "Semibold",
              700: "Bold",
              900: "Black",
            }}
            change={(v) =>
              set({ ...data, weight: Number(v), fontWeight: undefined })
            }
          />
          <input
            aria-label="Size"
            type="number"
            min="8"
            max="96"
            value={size}
            onChange={(e) => field("size", Number(e.target.value))}
          />
          {code && (
            <Choice
              label="Indentation"
              value={spaces}
              options={{ 2: "2 spaces", 4: "4 spaces", 8: "8 spaces" }}
              change={(v) => field("spaces", Number(v))}
            />
          )}
        </div>
        {lang === "Note" && (
          <div className="row">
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
        {error && <p role="alert">{error}</p>}
        {structured ? (
          <Structured data={data} set={set} />
        ) : code ? (
          <div
            className="source"
            style={{
              "--face": face,
              "--size": size + "px",
              "--weight": weight,
            }}
          >
            <CodeMirror
              autoFocus
              value={text}
              theme={document.querySelector(".km.night") ? "dark" : "light"}
              minHeight="220px"
              maxHeight="52vh"
              extensions={[
                languages[lang](),
                EditorState.tabSize.of(spaces),
                indentUnit.of(" ".repeat(spaces)),
              ]}
              onChange={(v) => field("text", v)}
            />
          </div>
        ) : (
          <textarea
            ref={input}
            autoFocus
            value={text}
            placeholder={
              math
                ? "Enter LaTeX, e.g. x^2 + y^2 = r^2"
                : "Write or paste here…"
            }
            onKeyDown={(e) => {
              if (lang === "Note" && e.key === "Enter") {
                const next = Object.keys(types).find(
                  (k) => "/" + k.toLowerCase() === text.trim().toLowerCase(),
                );
                if (next) {
                  e.preventDefault();
                  switchType(next, { ...data, text: "", marks: [] });
                }
              }
            }}
            onChange={(e) => field("text", e.target.value)}
          />
        )}
        {code || lang === "Note" || (!text.trim() && !types[lang]) ? (
          <div
            className="capture"
            aria-hidden="true"
            style={code ? undefined : { width: "min(700px, 75vw)" }}
          >
            {content}
          </div>
        ) : (
          content
        )}
      </section>
    </div>
  );
}

import { createRoot } from "react-dom/client";

export async function renderCard(initial) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-12000px;top:0;pointer-events:none";
  host.style.width = Math.min(1000, Number(initial.previewWidth) || 700) + "px";
  document.body.append(host);
  const root = createRoot(host);
  try {
    const node = await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(Error("Preview unavailable")),
        20000,
      );
      root.render(
        <Card
          initial={initial}
          renderOnly={(el) => {
            if (el) {
              clearTimeout(timeout);
              resolve(el);
            }
          }}
        />,
      );
    });
    return await snapshot(node);
  } finally {
    root.unmount();
    host.remove();
  }
}
