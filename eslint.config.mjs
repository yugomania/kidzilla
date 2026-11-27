import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const MODULE_BOUNDARY_PATTERNS = [
  {
    group: [
      "@/modules/*/*",
      "@/modules/*/*/**",
      "**/modules/*/*",
      "**/modules/*/*/**",
      "../identity/*",
      "../curriculum/*",
      "../content/*",
      "../sessions/*",
      "../assessment/*",
      "../tutor/*",
      "../rewards/*",
      "../analytics/*",
    ],
    message:
      "Modular Monolith Boundary: Do not import module internal files. Import only from the module's public entry point (@/modules/<module-name>).",
  },
];

const AI_PROVIDER_SDK_PATTERNS = [
  {
    group: [
      "openai",
      "openai/*",
      "@google/generative-ai",
      "@google/genai",
      "@huggingface/inference",
      "@huggingface/*",
      "@anthropic-ai/*",
      "@ai-sdk/*",
      "langchain",
      "@langchain/*",
    ],
    message:
      "Tutor Gateway Boundary: Do not import AI provider SDKs outside src/modules/tutor.",
  },
];

const FORBIDDEN_PROVIDER_URL_REGEX =
  "(generativelanguage\\.googleapis\\.com|api\\.openai\\.com|api-inference\\.huggingface\\.co|router\\.huggingface\\.co|api\\.anthropic\\.com|127\\.0\\.0\\.1:11434|localhost:11434)";

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    files: ["src/modules/tutor/**/*.ts", "src/modules/tutor/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: MODULE_BOUNDARY_PATTERNS,
        },
      ],
    },
  },
  {
    ignores: ["src/modules/tutor/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [...MODULE_BOUNDARY_PATTERNS, ...AI_PROVIDER_SDK_PATTERNS],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: `Literal[value=/${FORBIDDEN_PROVIDER_URL_REGEX}/i]`,
          message:
            "Tutor Gateway Boundary: Provider URLs may only be called inside src/modules/tutor.",
        },
        {
          selector: `TemplateElement[value.raw=/${FORBIDDEN_PROVIDER_URL_REGEX}/i]`,
          message:
            "Tutor Gateway Boundary: Provider URLs may only be called inside src/modules/tutor.",
        },
      ],
    },
  },
  {
    files: [
      "src/components/**/*.ts",
      "src/components/**/*.tsx",
      "src/app/**/page.tsx",
      "src/app/layout.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...MODULE_BOUNDARY_PATTERNS,
            ...AI_PROVIDER_SDK_PATTERNS,
            {
              group: ["@/modules/tutor", "**/modules/tutor", "**/modules/tutor/**"],
              message:
                "Server-Only Boundary: Client UI components and pages cannot import src/modules/tutor.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
