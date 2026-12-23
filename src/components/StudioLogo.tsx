export function StudioLogo({ small = false }: { small?: boolean }) {
  return (
    <span className={small ? "studio-logo small" : "studio-logo"}>
      <svg viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          d="M14 2 25 8.3v11.4L14 26 3 19.7V8.3L14 2Z"
          stroke="currentColor"
          strokeWidth="1.4"
        />
        <path d="m14 7 6 3.5v7L14 21l-6-3.5v-7L14 7Z" stroke="currentColor" strokeWidth="1.4" />
        <path
          d="m8 10.5 6 3.5 6-3.5M14 14v7M14 2v5M3 19.7l5-2.2m12 0 5 2.2"
          stroke="currentColor"
          strokeWidth="1.2"
        />
      </svg>
    </span>
  );
}
