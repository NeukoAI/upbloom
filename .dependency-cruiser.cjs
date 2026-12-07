/** Module rules. See docs/agent-readiness.md and packages/README.md. */
module.exports = {
  forbidden: [
    {
      name: "no-cycles",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "entry-points-only",
      comment: "Import another package only through its root files. Subfolders are private.",
      severity: "error",
      from: { path: "^(apps|packages|plugins)/([^/]+)/" },
      to: {
        path: "^(apps|packages|plugins)/([^/]+)/.+/",
        pathNot: "^$1/$2/",
      },
    },
    {
      name: "tests-through-entry-points",
      comment:
        "Tests import their own package through its root files, the same interface callers use.",
      severity: "error",
      from: { path: "^(apps|packages|plugins)/([^/]+)/tests/" },
      to: { path: "^$1/$2/[^/]+/", pathNot: "^$1/$2/tests/" },
    },
    {
      name: "service-role-only-in-jobs",
      comment: "The service-role client bypasses RLS. Request paths query as the user.",
      severity: "error",
      from: { pathNot: ["^packages/db/", "^apps/server/src/worker/"] },
      to: { path: "^packages/db/admin\\.ts$" },
    },
    {
      name: "core-is-pure",
      comment: "packages/core does no I/O and imports only packages/contract.",
      severity: "error",
      from: { path: "^packages/core/" },
      to: {
        pathNot: ["^packages/core/", "^packages/contract/", "node_modules/zod/"],
      },
    },
    {
      name: "apps-do-not-import-apps",
      severity: "error",
      from: { path: "^apps/([^/]+)/" },
      to: { path: "^apps/", pathNot: "^apps/$1/" },
    },
    {
      name: "packages-do-not-import-apps",
      severity: "error",
      from: { path: "^(packages|plugins)/" },
      to: { path: "^apps/" },
    },
    {
      name: "ui-sdk-only-in-widgets",
      severity: "error",
      from: { pathNot: "^packages/widgets/" },
      to: { path: "node_modules/@ui-sdk/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(node_modules|dist)/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
  },
};
