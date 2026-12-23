import type { Metadata, Viewport } from "next";
import { Caveat, DM_Sans, Fraunces } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Studio", template: "%s · Studio" },
  description: "A conversational architectural workspace: design, measure, build 3D models, and explore ideas.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Studio", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFF9F2" },
    { media: "(prefers-color-scheme: dark)", color: "#242321" },
  ],
};

// Applies the saved theme before paint so there is no flash. Static string, no user input.
const themeScript = `(function(){try{var t=localStorage.getItem('sk-theme');var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-GB"
      className={`h-full antialiased ${dmSans.variable} ${fraunces.variable} ${caveat.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full bg-canvas text-ink">
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            className: "!bg-raised !text-ink !border-line !rounded-md !font-sans",
          }}
        />
      </body>
    </html>
  );
}
