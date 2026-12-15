import type { MetadataRoute } from "next";

/**
 * Web app manifest. Next serves this at /manifest.webmanifest; the proxy skips paths with a dot,
 * so the locale redirect never touches it.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/en",
    name: "Cumulo — All your clouds. One calm place.",
    short_name: "Cumulo",
    description:
      "Cumulo joins Google Drive, Dropbox and OneDrive into one calm browser. Read-only access, encrypted tokens, no file contents stored.",
    start_url: "/en",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f2f9ff",
    theme_color: "#0b1220",
    categories: ["productivity", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
