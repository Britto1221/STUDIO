/** Studio's architectural door swing, drawn in plan. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M6 19V5" strokeLinecap="round" />
      <path d="M6 5a14 14 0 0 1 14 14" strokeOpacity="0.55" />
      <path d="M3.5 19H20" strokeLinecap="round" />
    </svg>
  );
}
