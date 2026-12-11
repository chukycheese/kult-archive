/* kult-archive — ESLint 9 flat config
 *
 * 최소 도입: @eslint/js 의 recommended 규칙만 쓴다.
 * 스타일 규칙·Prettier·타입 규칙은 넣지 않는다.
 */
import js from "@eslint/js";

export default [
  {
    /* 손으로 쓴 소스만 검사한다.
     * public/data·public/org·public/*.html·sitemap 은 scripts/build-pages.mjs 가 만드는 산출물이라 제외. */
    ignores: [
      "node_modules/",
      ".wrangler/",
      "screenshots/",
      "public/data/",
      "public/org/",
      "public/*.html",
      "public/sitemap.xml",
      "public/llms.txt",
      "public/robots.txt",
      "public/manifest.webmanifest",
    ],
  },
  js.configs.recommended,
  {
    /* 브라우저가 그대로 부르는 스크립트(public/*.js). IIFE·var 스타일이라 script 로 검사한다. */
    files: ["public/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "script",
      globals: {
        window: "readonly",
        document: "readonly",
        localStorage: "readonly",
        navigator: "readonly",
        location: "readonly",
        history: "readonly",
        fetch: "readonly",
        console: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        requestAnimationFrame: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        IntersectionObserver: "readonly",
        matchMedia: "readonly",
        structuredClone: "readonly",
        CustomEvent: "readonly",
        alert: "readonly",
        /* core.js·symbols.js 의 UMD 꼬리표가 typeof module 로 CommonJS 여부를 확인한다.
         * 브라우저에는 없는 이름이므로 전역으로 선언한다(값을 쓰지 않고 module.exports 만 채운다). */
        module: "readonly",
      },
    },
  },
  {
    /* Node 에서 도는 빌드 스크립트·테스트·이 설정 파일. */
    files: ["scripts/**/*.mjs", "tests/**/*.mjs", "eslint.config.mjs"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: {
        process: "readonly",
        console: "readonly",
        Buffer: "readonly",
        URL: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
      },
    },
  },
];
