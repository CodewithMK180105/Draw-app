import { ThemeSwitch, useDark } from "./theme";
import Link from "next/link";
import { useState, useRef } from "react";
import { Brand, Icon } from "./brand";
import { BoardTour, Questions } from "./tour";
const tools = [
  [
    "note",
    "Write in context",
    "Format notes, highlight the key lines and bring Markdown files onto the canvas.",
  ],
  [
    "diagram",
    "Draw connections",
    "Map out a flow with shapes and connectors, or sketch an idea freehand.",
  ],
  [
    "code",
    "Keep code close",
    "Edit JavaScript, Python, C++, Java and Go with syntax highlighting and adjustable indentation.",
  ],
  [
    "people",
    "Work side by side",
    "Invite editors or viewers and follow their cursors as the board changes.",
  ],
];
function Rocket() {
  return (
    <svg
      className="rocket"
      viewBox="0 0 500 400"
      fill="none"
      stroke="#351832"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d="M27 302C-8 230 143 136 314 153S512 292 424 319C337 346 129 287 106 211"
        strokeDasharray="6 10"
        strokeWidth="2"
      />
      <g className="ship">
        <g transform="translate(250 200) rotate(37)">
          <path
            d="M-47 0Q-102 21-91 111L-43 68M47 0Q102 21 91 111L43 68"
            fill="#ffb629"
          />
          <path d="M-39 81Q-80-47 0-148Q80-47 39 81Z" fill="white" />
          <path
            d="M0-148Q-27-115-37-78Q0-64 37-78Q27-115 0-148Z"
            fill="#ffbf37"
          />
          <path d="M36-65Q55 4 30 73" stroke="#d3cede" strokeWidth="9" />
          <circle cy="-14" r="33" fill="#f5b22e" />
          <circle cy="-14" r="23" fill="#421f41" />
          <path d="M-13-16q1-9 11-11" stroke="white" />
          <path d="M-35 81h70l-6 16h-58Z" fill="#421f41" />
          <path
            className="flame"
            d="M-20 103Q-30 138 0 188Q31 139 20 103Z"
            fill="#ffbd31"
          />
          <path d="M0 116v36M-44 115l-4 38M44 122v25" strokeWidth="3" />
        </g>
      </g>
      <path
        className="trail"
        d="M162 322Q114 386 48 351T49 304Q76 334 5 354"
        strokeWidth="3"
      />
      {[
        [85, 152],
        [376, 244],
        [235, 57],
        [415, 87],
        [315, 353],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={"translate(" + x + " " + y + ")"}
          d="M0-14Q2-2 13 0Q2 2 0 14Q-2 2-13 0Q-2-2 0-14Z"
          fill="#ffc339"
          strokeWidth="2.5"
        />
      ))}
    </svg>
  );
}
function Leaf({ page }) {
  return (
    <div className="sheet">
      <div className="sheetTop">
        PROJECT ORBIT <span>0{page + 1} / 03</span>
      </div>
      {page === 0 ? (
        <Rocket />
      ) : page === 1 ? (
        <div className="flow">
          <b>Launch plan</b>
          <span>Prototype</span>↓<span>Flight test</span>↓<span>Lift off!</span>
        </div>
      ) : (
        <pre className="orbitCode">
          <b>function</b> launch() {"{"}
          <br /> <b>const</b> ready = checkFuel();
          <br /> <b>if</b> (ready) liftOff();
          <br />
          {"}"}
        </pre>
      )}
    </div>
  );
}
export function Sketchbook() {
  const [flipping, flip] = useState(false);
  function next() {
    if (flipping) return;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) flip(true);
    setPage((old) => (old + 1) % 3);
  }

  const [page, setPage] = useState(0);
  return (
    <div className={"bookWrap" + (flipping ? " turning" : "")}>
      <div className="book">
        <Leaf page={page} />
        {flipping && (
          <div
            aria-hidden="true"
            className="paperTurn"
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) flip(false);
            }}
          >
            <Leaf page={(page + 2) % 3} />
            <div className="verso" />
          </div>
        )}
        <div className="rings" />
        <button className="turn" onClick={next} aria-label="Turn notebook page">
          <Icon name="arrow" />
        </button>
      </div>
      <div className="postit">
        Launch day <br />
        <em>Friday!</em>
      </div>
      <div className="pointer">
        <svg width="27" height="30" viewBox="0 0 27 30">
          <path
            d="M2 2L24 19L12 18L6 27Z"
            fill="#49204d"
            stroke="white"
            strokeWidth="2"
          />
        </svg>
        <b>Maya</b>
      </div>
    </div>
  );
}
function Demo() {
  const [mode, setMode] = useState("pen"),
    [strokes, setStrokes] = useState([]),
    [text, setText] = useState("Sketch a better route");
  const active = useRef(null);
  function move(e, start) {
    const svg = e.currentTarget;
    if (start) {
      svg.setPointerCapture(e.pointerId);
      active.current = e.pointerId;
    }
    if (active.current !== e.pointerId) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.getScreenCTM().inverse(),
    );
    const xy = Math.round(p.x) + " " + Math.round(p.y);
    setStrokes((old) =>
      start
        ? [...old, { mode, d: "M" + xy + "l.1 .1" }]
        : old.map((s, i) =>
            i === old.length - 1 ? { ...s, d: s.d + "L" + xy } : s,
          ),
    );
  }
  return (
    <section id="demo" className="sample">
      <div className="wrap">
        <div className="demoTitle">
          <div>
            <small>THE PLAYGROUND</small>
            <h2>Give it a draw.</h2>
          </div>
          <p>
            Draw on the grid or edit the sticky note.
            <br />
            This practice board resets on refresh.
          </p>
        </div>
        <div className="playboard">
          <div className="pens">
            {["pen", "marker"].map((m) => (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {m === "pen" ? "Pen" : "Highlighter"}
              </button>
            ))}
            <button
              disabled={!strokes.length}
              onClick={() => setStrokes((s) => s.slice(0, -1))}
            >
              Undo
            </button>
            <button
              onClick={() => {
                setStrokes([]);
                setText("Sketch a better route");
              }}
            >
              Reset
            </button>
          </div>
          <svg
            viewBox="0 0 900 350"
            preserveAspectRatio="none"
            aria-label="Drawing area"
            onPointerDown={(e) => move(e, true)}
            onPointerMove={(e) => move(e, false)}
            onLostPointerCapture={() => (active.current = null)}
          >
            {strokes.map(({ mode, d }, i) => (
              <path
                key={i}
                d={d}
                vectorEffect="non-scaling-stroke"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                stroke={mode === "pen" ? "#351832" : "#ffbc3888"}
                strokeWidth={mode === "pen" ? 3 : 19}
              />
            ))}
          </svg>
          <textarea
            aria-label="Practice note"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={80}
          />
        </div>
      </div>
    </section>
  );
}
function FlightDesk() {
  const [index, select] = useState(0);
  return (
    <div className="flightDesk">
      <div className="chapters">
        {tools.map(([icon, title, body], i) => (
          <button
            key={icon}
            aria-pressed={i === index}
            onClick={() => select(i)}
          >
            <span>0{i + 1}</span>
            <strong>{title}</strong>
            <Icon name="arrow" />
            {i === index && <p>{body}</p>}
          </button>
        ))}
      </div>
      <div className="studio">
        <div className="folio">
          <span>ORBIT / FIELD NOTES</span>
          <span>0{index + 1} — 04</span>
        </div>
        <div className="specimen" key={index}>
          {index === 0 ? (
            <div className="journal">
              <small>FLIGHT LOG / 08:30</small>
              <b>Test flight</b>
              <p>
                Check the <mark>landing route</mark> before launch.
              </p>
              <div>✓ &nbsp; Fuel levels</div>
              <div>□ &nbsp; Wind speed</div>
            </div>
          ) : index === 1 ? (
            <div className="route">
              <b>Ready?</b>
              <Icon name="arrow" size={35} />
              <b>Launch</b>
              <Icon name="arrow" size={35} />
              <b>Orbit</b>
            </div>
          ) : index === 2 ? (
            <pre>
              <small>flight.js</small>
              <br />
              <b>const</b> altitude = <em>120</em>;<br />
              <b>if</b> (altitude &gt; <em>100</em>) {"{"}
              <br /> enterOrbit();
              <br />
              {"}"}
            </pre>
          ) : (
            <div className="review">
              <i>Maya</i>
              <div>Ready for launch?</div>
              <div>All systems go!</div>
              <i>Leo</i>
            </div>
          )}
        </div>
        <svg
          className="flightPath"
          viewBox="0 0 600 135"
          fill="none"
          aria-hidden="true"
        >
          <path
            id="flightLine"
            d="M-20 118C126 145 300 28 194 32S241 197 425 66Q513 2 602 31"
            stroke="#ffce68"
            strokeDasharray="6 7"
            strokeWidth="1.6"
          />
          <g fill="#ffba29" stroke="#351832" strokeWidth="1.5">
            <path d="M25 0L-18 -16L-10 0L-18 16Z M-10 0H25" />
            <animateMotion dur="8s" rotate="auto" repeatCount="indefinite">
              <mpath href="#flightLine" />
            </animateMotion>
          </g>
        </svg>
      </div>
    </div>
  );
}
export default function Landing() {
  return (
    <div className={useDark() ? "landing midnight" : "landing"}>
      <div className="sky" aria-hidden="true" />
      <nav className="wrap">
        <Brand />
        <div>
          <a href="#features">Features</a>
          <a href="#demo">Demo</a>
          <a href="#tour">Board tour</a>
          <a href="#faq">FAQ</a>
        </div>
        <ThemeSwitch />
        <Link className="pill" href="/boards">
          Open workspace <Icon name="arrow" />
        </Link>
      </nav>
      <section className="hero wrap">
        <div>
          <small>
            <Icon name="star" /> COLLABORATIVE WHITEBOARD
          </small>
          <h1>
            Big ideas.
            <br />
            <em>One canvas.</em>
          </h1>
          <p>
            Sketch diagrams, write notes and edit code together on a shared,
            infinite whiteboard.
          </p>
          <div className="actions">
            <Link className="pill gold" href="/boards">
              Get started <Icon name="arrow" />
            </Link>
            <a className="watch" href="#demo">
              <Icon name="play" size={15} />
              Try the demo
            </a>
          </div>
        </div>
        <Sketchbook />
      </section>
      <section id="features" className="wrap">
        <small>FEATURES</small>
        <h2>Room for every idea.</h2>
        <FlightDesk />
      </section>
      <Demo />
      <BoardTour />
      <section className="wrap" id="steps">
        <small>HOW IT WORKS</small>
        <h2>From first line to shared plan.</h2>
        <div className="steps">
          {[
            [
              "Start a board",
              "Sign in with Google, choose New board and give your project a name.",
            ],
            [
              "Build your canvas",
              "Draw a flowchart, paste an image or drop in a code snippet.",
            ],
            [
              "Invite your team",
              "Open Collaborate and send an editor or viewer link.",
            ],
          ].map(([title, body], i) => (
            <article key={title}>
              <em>0{i + 1}</em>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <Questions />
      <div className="wrap finish">
        <h2>What will you sketch first?</h2>
        <Link className="pill" href="/boards">
          Open workspace <Icon name="arrow" />
        </Link>
      </div>
      <footer className="wrap">
        <Brand />
        <a href="#features">Features</a>
        <a href="#demo">Demo</a>
        <a href="#steps">How it works</a>
        <a href="#tour">Board tour</a>
        <a href="#faq">FAQ</a>
        <a href="#top">Back to top ↑</a>
      </footer>
    </div>
  );
}
