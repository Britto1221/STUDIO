/** Shared artwork for the generated app icons: the Studio K mark on the deep green accent. */
export function AppMark({ size }: { size: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#293b31" }}>
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" stroke="#f3f0e8" strokeWidth="1.6">
        <rect x="2.5" y="2.5" width="19" height="19" rx="1.5" strokeOpacity="0.4" />
        <path d="M8 6v12M8 12.5 16 6M10.6 10.6 16 18" strokeLinecap="square" />
      </svg>
    </div>
  );
}
