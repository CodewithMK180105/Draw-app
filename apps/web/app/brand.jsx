const paths = {
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6",
  table: "M3 4h18v16H3z M3 10h18 M10 10v10",
  equation: "M19 6V3H5l9 9-9 9h14v-3",
  sticky: "M3 3h18v11l-7 7H3z M14 21v-7h7",
  note: "M5 3h14v12l-6 6H5z M13 21v-6h6 M8 8h8 M8 12h4",
  code: "M7 6l-6 6 6 6 M17 6l6 6-6 6 M14 3l-4 18",
  people:
    "M2 21v-2q0-5 7-5t7 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M18 15q5 1 4 6",
  pen: "M3 21l2-6L17 3q1-1 3 1t1 3L9 19z M15 5l4 4",
  upload: "M12 16V3m-6 6 6-6 6 6M3 15v6h18v-6",
  arrow: "M3 12h18m-7-7 7 7-7 7",
  back: "M21 12H3l7-7m-7 7 7 7",
  star: "M12 1v22M1 12h22M4 4l16 16M4 20 20 4",
  diagram: "M2 3h8v7H2z M14 14h8v7h-8z M6 10v8h8 M10 6h8v8",
  check: "M3 12l6 6L21 5",
  markdown: "M2 18V6l5 6 5-6v12 M19 6v12l-3-4m3 4 3-4",
  play: "M6 3l14 9-14 9z",
};
export function Icon({ name, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <a className="wordmark" href="/">
      <svg viewBox="0 0 40 40" width="36" height="36" aria-hidden="true">
        <rect width="40" height="40" rx="12" fill="#ffbf37" />
        <path
          fill="#341933"
          d="M8 10q6-1 11 3v19q-5-4-11-3zm13 3q5-4 11-3v19q-6-1-11 3z"
        />
      </svg>
      KeepMyNotes
    </a>
  );
}
