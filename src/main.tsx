import React from "react";
import ReactDOM from "react-dom/client";
import "./styles/tokens.css";
import "./styles/base.css";
import { applyAppearance, loadAppearance } from "./lib/appearance";
import App from "./App";

// Apply the saved theme, font size and density before the first render so nothing flashes.
applyAppearance(loadAppearance());

async function start() {
  // In a plain browser during development, answer backend calls with sample data.
  // The dynamic import sits behind import.meta.env.DEV, so production builds drop it.
  if (import.meta.env.DEV && !("__TAURI_INTERNALS__" in window)) {
    const { installPreviewBackend } = await import("./dev/previewBackend");
    installPreviewBackend();
  }

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

void start();
