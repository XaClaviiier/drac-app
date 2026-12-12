import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./styles/workspace.css";
import App from "./App";
import { shouldReloadAfterChunkError } from "./lib/chunkReload";
import { installKeepCaretOnTransform } from "./lib/keepCaretOnTransform";

installKeepCaretOnTransform();

// Halaman dimuat per chunk. Bila tab lama meminta chunk dari versi sebelum
// deploy (sudah dihapus di server), muat ulang sekali untuk mengambil versi baru.
window.addEventListener("vite:preloadError", (event) => {
  let storage: Storage | null = null;
  try { storage = window.sessionStorage; } catch { storage = null; }
  if (storage && shouldReloadAfterChunkError(storage)) {
    event.preventDefault();
    window.location.reload();
  }
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
