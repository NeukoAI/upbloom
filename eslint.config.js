import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/*.generated.*",
      "apps/ios/**",
      ".claude/skills/**",
    ],
  },
  { linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" } },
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
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
      ],
      "no-console": "error",
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read settings only in the package's config.ts, parsed with Zod.",
        },
        ...["raw", "lit", "ref", "id"].map((property) => ({
          object: "sql",
          property,
          message:
            "Pass values through sql`${value}` or the Kysely builder. String-built SQL is an injection risk.",
        })),
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.object.name='JSON'][callee.property.name='parse']",
          message: "Parse external data with a Zod schema from @upbloom/contract.",
        },
        {
          selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/]",
          message: "Use a design token from @upbloom/tokens, not a raw color.",
        },
        {
          selector: "Literal[value=/^(rgba?|hsla?)\\(/]",
          message: "Use a design token from @upbloom/tokens, not a raw color.",
        },
        {
          selector: "Property[key.name='fontSize'][value.type='Literal']",
          message: "Use a type size token from @upbloom/tokens.",
        },
        {
          selector: "CatchClause:not(:has(ThrowStatement))",
          message:
            "Rethrow, or let the error surface. A catch that swallows hides the bug. Fix the root cause.",
        },
        {
          selector:
            "CallExpression[callee.object.name='vi'][callee.property.name='mock'] > Literal[value=/^\\./]",
          message:
            "Mock only at system boundaries. Test our own modules through their entry points.",
        },
        {
          selector: "Property[key.name='jobKeyMode'][value.value='unsafe_dedupe']",
          message: "unsafe_dedupe drops real work. Make the task idempotent and use jobKey().",
        },
        {
          selector:
            "MemberExpression[object.property.name='req'][property.name=/^(json|query|queries|param|parseBody|text|formData|header)$/]",
          message: "Read request input through the Zod validator middleware, then c.req.valid().",
        },
      ],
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
    languageOptions: {
      sourceType: "commonjs",
      globals: { module: "writable", require: "readonly" },
    },
  },
);
