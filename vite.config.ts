import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Porta fixa: o Tauri aponta para ela em tauri.conf.json (devUrl).
export default defineConfig({
  clearScreen: false,
  resolve: {
    alias: {
      // O wrapper ESM do pacote perde os exports nomeados após a conversão
      // CommonJS do Vite. Usar a entrada CommonJS diretamente evita isso.
      "@mongodb-js/shell-bson-parser": fileURLToPath(new URL(
        "./node_modules/@mongodb-js/shell-bson-parser/dist/index.js", import.meta.url,
      )),
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // Não vigiar o backend nem o Instant Client embutido.
      ignored: ["**/src-tauri/**", "**/runtime/**", "**/ferramentas/**"],
    },
  },
  build: {
    rollupOptions: { input: ["index.html", "execucao-trabalho.html"] },
    // O WebView2 no Windows é atual; não há necessidade de transpilar para baixo.
    target: "chrome110",
    minify: "esbuild",
    sourcemap: false,
  },
});
