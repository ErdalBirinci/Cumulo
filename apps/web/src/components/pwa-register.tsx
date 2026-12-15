"use client";

import { useEffect } from "react";

/**
 * Registers the service worker that makes Cumulo installable and shows the offline page.
 * Browsers only allow service workers on HTTPS or localhost.
 */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Registration can fail on insecure origins or private modes. The app still works.
      });
    };

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }
  }, []);

  return null;
}
