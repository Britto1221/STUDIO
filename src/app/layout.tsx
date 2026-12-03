import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Newsreader } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const ui = Hanken_Grotesk({ variable: "--font-ui", subsets: ["latin"], display: "swap" });
const display = Newsreader({
  variable: "--font-display-face",
  subsets: ["latin"],
  display: "swap",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: { default: "Studio K", template: "%s · Studio K" },
  description: "A private architecture workspace: measure, organise and prepare visualisations.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f2eb" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1a18" },
  ],
};

// Applies the saved theme before paint so there is no flash. Static string, no user input.
const themeScript = `(function(){try{var t=localStorage.getItem('sk-theme');var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${ui.variable} ${display.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-canvas text-ink">
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            className: "!bg-raised !text-ink !border-line !rounded-md !font-sans",
          }}
        />
      </body>
    </html>
  );
}
