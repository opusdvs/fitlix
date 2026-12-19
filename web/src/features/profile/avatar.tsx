import styles from "./profile.module.css";

export function Avatar({ name }: { name: string | null }) {
  const initial = name && Array.from(name)[0].toUpperCase();
  return (
    <span className={styles.avatar} aria-hidden="true">
      {initial || (
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20a8 6 0 0 1 16 0" />
        </svg>
      )}
    </span>
  );
}
