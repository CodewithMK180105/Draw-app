import { useState, useEffect } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { Loader } from "./loader";
import { Icon } from "./brand";

export const types = {
  Sticky: "Sticky note",
  Checklist: "Checklist",
  Table: "Table",
  Equation: "LaTeX equation",
};
export const colors = ["#ffe48a", "#f8cabb", "#c4eddc", "#d3e8ff", "#e6d6ff"];
export function asCard(data, lang) {
  const lines = data.text.split("\n");
  const card = { ...data, lang, rows: undefined, items: undefined };
  if (
    lang === data.lang &&
    ((lang === "Checklist" && data.items) || (lang === "Table" && data.rows))
  )
    return data;
  if (lang === "Checklist")
    return tasks(
      card,
      lines.map((text) => ({ text, done: false })),
    );
  if (lang === "Table") {
    const rows = lines.map((line) => line.split("\t"));
    const n = rows.reduce((max, r) => Math.max(max, r.length), 2);
    if (n > 20 || rows.length > 100)
      throw Error("Use up to 100 rows and 20 columns.");
    if (rows.length === 1) rows.push([]);
    return grid(
      card,
      rows.map((r) => Array.from({ length: n }, (_, i) => r[i] || "")),
    );
  }
  return card;
}
function grid(card, rows) {
  return { ...card, rows, text: rows.map((r) => r.join("\t")).join("\n") };
}
function tasks(card, items) {
  return { ...card, items, text: items.map((i) => i.text).join("\n") };
}
export function equation(text) {
  if (!text.trim()) return {};
  if (text.length > 10000)
    return { error: "Equations support up to 10,000 characters." };
  try {
    return {
      html: katex.renderToString(text, {
        trust: false,
        maxSize: 20,
        maxExpand: 500,
        displayMode: true,
        output: "html",
      }),
    };
  } catch (e) {
    return { error: e.message };
  }
}

export function Structured({ data, set }) {
  const { rows, items } = data;
  if (data.lang === "Checklist") {
    const change = (i, patch) =>
      set(
        tasks(
          data,
          items.map((v, j) => (i === j ? { ...v, ...patch } : v)),
        ),
      );
    return (
      <div className="taskList">
        <small>
          {items.filter((t) => t.done).length} of {items.length} complete
        </small>
        {items.map((v, i) => (
          <div key={i} className={v.done ? "taskDone" : ""}>
            {set ? (
              <>
                <input
                  aria-label={"Complete item " + (i + 1)}
                  type="checkbox"
                  checked={v.done}
                  onChange={(e) => change(i, { done: e.target.checked })}
                />
                <input
                  aria-label={"Item " + (i + 1)}
                  value={v.text}
                  placeholder="New task"
                  onChange={(e) => change(i, { text: e.target.value })}
                />
                <button
                  aria-label={"Remove item " + (i + 1)}
                  disabled={items.length === 1}
                  onClick={() =>
                    set(
                      tasks(
                        data,
                        items.filter((_, j) => i !== j),
                      ),
                    )
                  }
                >
                  ×
                </button>
              </>
            ) : (
              <>
                <span>{v.done ? "☑" : "☐"}</span>
                <span>{v.text}</span>
              </>
            )}
          </div>
        ))}
        {set && (
          <button
            onClick={() =>
              set(tasks(data, [...items, { text: "", done: false }]))
            }
          >
            + Add item
          </button>
        )}
      </div>
    );
  }
  const n = rows[0].length;
  return (
    <div className="gridNote">
      <table>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>
                  {set ? (
                    <input
                      aria-label={"Row " + (i + 1) + " column " + (j + 1)}
                      value={cell}
                      onChange={(e) =>
                        set(
                          grid(
                            data,
                            rows.map((r, a) =>
                              a === i
                                ? r.map((v, b) =>
                                    b === j ? e.target.value : v,
                                  )
                                : r,
                            ),
                          ),
                        )
                      }
                    />
                  ) : (
                    cell
                  )}
                </td>
              ))}
              {set && (
                <td>
                  <button
                    disabled={rows.length === 1}
                    aria-label={"Delete row " + (i + 1)}
                    onClick={() =>
                      set(
                        grid(
                          data,
                          rows.filter((_, a) => a !== i),
                        ),
                      )
                    }
                  >
                    ×
                  </button>
                </td>
              )}
            </tr>
          ))}
          {set && (
            <tr>
              {rows[0].map((_, j) => (
                <td key={j}>
                  <button
                    aria-label={"Delete column " + (j + 1)}
                    disabled={n === 1}
                    onClick={() =>
                      set(
                        grid(
                          data,
                          rows.map((r) => r.filter((_, b) => b !== j)),
                        ),
                      )
                    }
                  >
                    − Column
                  </button>
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
      {set && (
        <div className="row">
          <button
            disabled={rows.length >= 100}
            onClick={() => set(grid(data, [...rows, Array(n).fill("")]))}
          >
            + Row
          </button>
          <button
            disabled={n >= 20}
            onClick={() =>
              set(
                grid(
                  data,
                  rows.map((r) => [...r, ""]),
                ),
              )
            }
          >
            + Column
          </button>
        </div>
      )}
    </div>
  );
}

const presets = [
  {
    title: "Weekly planner",
    card: asCard(
      {
        text: "Day\tPriority\tOwner\nMonday\t\t\nTuesday\t\t\nWednesday\t\t\nThursday\t\t\nFriday\t\t",
      },
      "Table",
    ),
  },
  {
    title: "Release checklist",
    card: asCard(
      { text: "Run tests\nReview changes\nPublish release" },
      "Checklist",
    ),
  },
  {
    title: "Meeting notes",
    card: {
      lang: "Markdown",
      text: "# Meeting notes\n\n## Decisions\n\n- \n\n## Next steps\n\n- ",
    },
  },
];
export function InsertMenu({ request, choose, close, pdf }) {
  const [saved, save] = useState(),
    [query, search] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    request("templates")
      .then(save)
      .catch((e) => fail(e.message));
  }, [request]);
  const filter = query.replace("/", "").trim().toLowerCase();
  const groups = Object.entries({
    Tools: [
      ...Object.entries({
        ...types,
        Note: "Note",
        Markdown: "Markdown",
        javascript: "Code",
      }).map(([lang, title]) => ({ title, card: asCard({ text: "" }, lang) })),
      { title: "PDF", pdf: true },
    ],
    Templates: presets,
    Personal: saved || [],
  })
    .map(([label, items]) => ({
      label,
      items: items.filter(
        (v) =>
          v.title.toLowerCase().includes(filter) ||
          v.card?.lang.toLowerCase().startsWith(filter),
      ),
    }))
    .filter((group) => group.items.length);
  function run(cmd) {
    if (cmd.pdf) pdf();
    else choose(cmd.card);
    close();
  }
  return (
    <div className="veil">
      <section
        className="insertMenu"
        role="dialog"
        aria-label="Insert"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") close();
        }}
      >
        <div className="row">
          <b>Insert</b>
          <button onClick={close}>Close</button>
        </div>
        <div className="insertSearch">
          <Icon name="search" />
          <input
            autoFocus
            aria-label="Slash command"
            placeholder="Search tools and templates"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && groups.length) run(groups[0].items[0]);
            }}
          />
        </div>
        <div className="insertResults">
          {groups.map(({ label, items }) => (
            <div key={label}>
              <h3>{label}</h3>
              {items.map((c) => (
                <div className="insertLine" key={c.id || c.title}>
                  <button onClick={() => run(c)}>
                    <Icon
                      name={
                        c.pdf
                          ? "upload"
                          : {
                              Checklist: "check",
                              javascript: "code",
                              Sticky: "sticky",
                              Table: "table",
                              Equation: "equation",
                              Markdown: "markdown",
                            }[c.card?.lang] || "note"
                      }
                    />
                    {c.title}
                  </button>
                  {c.id && (
                    <button
                      aria-label={"Delete " + c.title}
                      onClick={async () => {
                        try {
                          await request("deleteTemplate", { id: c.id });
                          save(saved.filter((v) => v.id !== c.id));
                        } catch (e) {
                          fail(e.message);
                        }
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
          {!saved && !error && <Loader label="Loading templates" />}
          {!groups.length && saved && <p>No matching items.</p>}
          {error && <p role="alert">{error}</p>}
        </div>
      </section>
    </div>
  );
}
