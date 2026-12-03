"use client";

// Replaces the root layout when it fails, so it carries its own document and minimal inline styling
// (globals.css is not guaranteed to load here). Colours follow the OS scheme.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-GB">
      <head>
        <title>Something went wrong · Studio K</title>
        <style>{`
          body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:#f4f2eb;color:#22211e}
          main{max-width:26rem;padding:1.5rem}
          h1{font:400 1.75rem/1.2 Georgia,serif;margin:0 0 .5rem}
          p{margin:0 0 1rem;font-size:.875rem;line-height:1.5;color:#5f5b52}
          button{height:2.5rem;padding:0 1rem;border-radius:6px;border:0;background:#4f5d43;color:#f7f6f0;font-size:.875rem;font-weight:500;cursor:pointer}
          button:focus-visible{outline:2px solid #4f5d43;outline-offset:2px}
          @media (prefers-color-scheme:dark){body{background:#1b1a18;color:#e9e5db}p{color:#a7a194}button{background:#a9b893;color:#1b1a18}}
        `}</style>
      </head>
      <body>
        <main>
          <h1>Something went wrong</h1>
          <p>Studio K hit an unexpected problem. Your saved work is safe. Try again.</p>
          <button type="button" onClick={() => retry()}>Try again</button>
        </main>
      </body>
    </html>
  );
}
