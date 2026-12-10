import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";

const { livePreview } = createRequire(import.meta.url)(
  "./scripts/site/live-preview.cjs",
);

export default defineConfig({
  base: "./",
  appType: "mpa",
  assetsInclude: ["**/*.xlsx"],
  plugins: [react(), livePreview()],
  build: {
    outDir: "dist/workspace",
    manifest: true,
    minify: "terser",
    terserOptions: { ecma: 2022, compress: { passes: 2 } },
    cssCodeSplit: true,
    rollupOptions: {
      preserveEntrySignatures: "strict",
      input: {
        converter: "src/converter/mount.ts",
        workspace: "src/workspace-entry.ts",
        agenda: "src/agenda/mount.ts",
      },
      output: {
        entryFileNames: "[name]-[hash].js",
      },
    },
  },
});
