import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@data": fileURLToPath(new URL("./data", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // La primera pasada de los evaluadores sobre las 1.523 zonas carga datos e índices (~4,5 s en frío).
    testTimeout: 120_000, // sin comuna se analizan todas las comunas cargadas (3+ y creciendo)
    include: ["**/*.test.ts"],
    exclude: ["node_modules", ".next"],
  },
});
