import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { defineConfig } from "vitest/config";

// `single`(게임)과 `single-lab`(성능 측정)은 휴대폰 확인용 페이지를 HTML 파일 하나로 묶는다.
export default defineConfig(({ mode }) => {
  const single = mode.startsWith("single");
  const input = single ? [mode === "single" ? "index.html" : "lab.html"] : ["index.html", "lab.html"];
  return {
    plugins: [react(), ...(single ? [viteSingleFile()] : [])],
    build: { outDir: single ? `dist-${mode}` : "dist", chunkSizeWarningLimit: 2000, rollupOptions: { input } },
    test: { include: ["tests/**/*.test.ts"] },
  };
});
