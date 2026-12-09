import { defineConfig, lazyPlugins } from "vite-plus";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";

import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const config = defineConfig({
  staged: {
    "*": "vp check --fix",
  },
  fmt: {
    ignorePatterns: ["supabase/**", "src/routeTree.gen.ts"],
  },
  lint: {
    ignorePatterns: ["supabase/**", "src/routeTree.gen.ts"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
  resolve: { tsconfigPaths: true },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    passWithNoTests: true,
  },
  plugins: lazyPlugins(() => [
    tailwindcss(),
    tanstackStart({
      // index.html lets Cloudflare Pages serve the app for every path (its SPA fallback).
      spa: { enabled: true, prerender: { outputPath: "/index", autoSubfolderIndex: false } },
    }),
    viteReact(),
  ]),
});

export default config;
