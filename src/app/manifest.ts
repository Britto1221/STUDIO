import type { MetadataRoute } from "next";

/** Lets Studio K be added to a phone's home screen and open full-screen, like an installed app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Studio K",
    short_name: "Studio K",
    description: "A private architecture workspace: measure, organise and prepare visualisations.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f4f2eb",
    theme_color: "#f4f2eb",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
