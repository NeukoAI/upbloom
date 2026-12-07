# Packages

Each package is a deep module: a lot of behavior behind a small interface.

```
packages/<name>/
  index.ts     public entry point. Other packages import only root files.
  lib/         implementation. Private to the package.
  tests/       tests. They import the package's root files only.
```

- Import another package only through its root files. `pnpm lint:modules` fails on a deep import.
- Expose a few small root files instead of one barrel that re-exports everything.
- `packages/core` does no I/O and imports only `packages/contract`.
- A new package needs a second consumer first. Until then it is a folder in the app that uses it.
