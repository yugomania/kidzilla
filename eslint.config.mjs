import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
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
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
