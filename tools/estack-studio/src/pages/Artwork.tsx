export function Logo() {
  return (
    <svg width="30" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden>
      <path d="M2 8.5 16 1l14 7.5L16 16zM2 16l5-2.7 9 4.9 9-4.9 5 2.7-14 7.5zM2 23.5l5-2.7 9 4.9 9-4.9 5 2.7L16 31z" />
    </svg>
  );
}

export function Stationery() {
  return (
    <svg
      className="stationery"
      viewBox="0 0 128 100"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path strokeDasharray="2 5" d="M17 69C-7 44 51 16 83 22s52 51 18 55-76 21-84-8Z" opacity=".4" />
      <g transform="rotate(-14 61 55)">
        <rect x="32" y="20" width="48" height="60" rx="6" fill="var(--call-bg)" />
      </g>
      <g transform="rotate(9 65 55)">
        <rect x="42" y="22" width="47" height="60" rx="5" fill="var(--panel)" />
        <path d="M52 36h13m-13 10h27m-27 8h27m-27 8h16" opacity=".65" />
        <path d="M70 73l2-10 24-32q4-4 8 2t0 5L79 69Z" fill="var(--call-bg)" />
        <path d="m72 63 7 6 25-31q3-6-7-8z" fill="currentColor" />
        <path d="m93 36 8 6" stroke="var(--panel)" />
      </g>
      <path d="m25 16 2 6 6 2-6 2-2 6-2-6-6-2 6-2zM101 72v9m-4.5-4.5h9M83 10v6m-3-3h6" />
    </svg>
  );
}
