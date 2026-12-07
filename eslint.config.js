import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/*.generated.*", "apps/ios/**"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/ban-ts-comment": ["error", { "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true }],
      "no-console": "error",
      "no-restricted-properties": ["error", {
        object: "process",
        property: "env",
        message: "Read settings only in the package's config.ts, parsed with Zod.",
      }],
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
        message: "Parse external data with a Zod schema from @upbloom/contract.",
      }, {
        selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
        message: "Use a design token from @upbloom/tokens, not a raw color.",
      }],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: ["**/config.ts"],
    rules: { "no-restricted-properties": "off" },
  },
  {
    files: ["*.js", "*.cjs"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ["*.cjs"],
    languageOptions: { sourceType: "commonjs", globals: { module: "writable", require: "readonly" } },
  },
);
