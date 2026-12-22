export function Loader({ label }) {
  return (
    <span className="busy" role="status">
      <i aria-hidden="true" />
      {label}
    </span>
  );
}
export function ThemeIcon({ dark }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {dark ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      ) : (
        <path
          d="M20.8 14A9.2 9.2 0 0 1 10 3.2 9.2 9.2 0 1 0 20.8 14Z"
          fill="currentColor"
          fillOpacity=".13"
        />
      )}
    </svg>
  );
}
