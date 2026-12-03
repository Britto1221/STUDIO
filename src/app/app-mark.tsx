/** Shared artwork for the generated app icons: the Studio mark on the deep green accent. */
export function AppMark({ size }: { size: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#293b31" }}>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke="#f3f0e8" strokeWidth="1.6">
        <path d="M6 19V5" strokeLinecap="round" />
        <path d="M6 5a14 14 0 0 1 14 14" strokeOpacity="0.55" />
        <path d="M3.5 19H20" strokeLinecap="round" />
      </svg>
    </div>
  );
}
