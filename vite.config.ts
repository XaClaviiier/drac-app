import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
// Build multi-file: index.html + assets/. Halaman dimuat per chunk (React.lazy),
// jadi pustaka berat seperti exceljs hanya diunduh saat fiturnya dipakai.
// Deploy wajib mengunggah seluruh isi dist/, bukan hanya index.html.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
