import { useState } from "react";
import { Icon } from "./brand";

const views = [
  [
    "Entire board",
    "See how a launch brief, a signup flow and a release checklist fit together on one page.",
    0,
    0,
  ],
  [
    "Launch brief",
    "Give the brief a named frame so everyone can find the goal in the table of contents.",
    25,
    23,
  ],
  [
    "Signup flow",
    "Save a bookmark at the exact zoom you need for a design review.",
    -23,
    21,
  ],
  [
    "Release checklist",
    "Jump straight to the checklist when the team meets on Friday.",
    0,
    -24,
  ],
];
export function BoardTour() {
  const [active, setActive] = useState(0);
  const [, description, x, y] = views[active];
  return (
    <section className="wrap boardTour" id="tour" aria-labelledby="tourTitle">
      <div>
        <small>INTERACTIVE BOARD TOUR</small>
        <h2 id="tourTitle">
          Find your place <em>in a click.</em>
        </h2>
        <p>Try a bookmark on this sample board.</p>
        <div className="tourStops" role="group" aria-label="Sample bookmarks">
          {views.map(([label], i) => (
            <button
              key={label}
              aria-pressed={active === i}
              onClick={() => setActive(i)}
            >
              <span>0{i + 1}</span>
              {label}
              <Icon name="arrow" />
            </button>
          ))}
        </div>
      </div>
      <div className="tourWindow">
        <div className="tourBar">
          <Icon name="diagram" /> Launch day <span> / </span> Friday{" "}
          <b>{active ? 180 : 100}%</b>
        </div>
        <div className="tourCrop">
          <div
            className="tourPaper"
            style={{
              transform:
                "scale(" +
                (active ? 1.8 : 1) +
                ") translate(" +
                x +
                "%, " +
                y +
                "%)",
            }}
          >
            <svg viewBox="0 0 600 400" aria-hidden="true">
              <path
                d="M246 107q32 -32 64 0l-14 -1m14 1 -5 -14M475 176q8 60 -48 98l6 -16m-6 16 17 -1"
                fill="none"
                stroke="#643863"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M91 212l8 19 20 5-20 7-8 20-6-20-21-7 21-5Z"
                fill="#ffb725"
              />
            </svg>
            <div className="briefSheet">
              <strong>Launch brief</strong>Help new teams start
              <br />
              their <mark>first board.</mark>
            </div>
            <div className="flowSheet">
              <strong>Signup flow</strong>
              <div>
                Sign in <Icon name="arrow" /> Create board
              </div>
            </div>
            <div className="checkSheet">
              <strong>Release checklist</strong>
              <span>✓ &nbsp; Test invites</span>
              <span>□ &nbsp; Publish guide</span>
            </div>
          </div>
        </div>
        <div className="tourCaption" aria-live="polite">
          {description}
        </div>
      </div>
    </section>
  );
}

const answers = [
  [
    "Can I try it without signing in?",
    "Yes. Draw or edit the sticky note in the playground above. Refreshing clears the demo. Sign in with Google to create a saved board.",
  ],
  [
    "How do I share a board for review?",
    "Open Collaborate and copy the viewer link for a read-only review. Use the editor link for teammates who need to make changes.",
  ],
  [
    "Can I bring in existing notes and code?",
    "Import Markdown or paste code into a code card. The editor supports C++, Java, Python, Go and JavaScript.",
  ],
  [
    "What happens when I star a board?",
    "It appears in your Favorites. Your star is personal and leaves your teammates’ workspaces unchanged.",
  ],
  [
    "Can I export a whole project?",
    "Export works one page at a time. Choose PNG or PDF for sharing, or Editable board to keep a copy you can import later.",
  ],
];
export function Questions() {
  return (
    <section className="wrap homeFaq" id="faq" aria-labelledby="faqTitle">
      <div>
        <small>FAQ</small>
        <h2 id="faqTitle">
          Before you <em>begin.</em>
        </h2>
      </div>
      <div>
        {answers.map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
