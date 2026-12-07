# Upbloom

Upbloom is a to-do list that fills itself from your data and shows how you grow across Body, Work, Mind and Spirit. It reads your calendar, Apple Health and meeting notes, checks off what you already did, and lets your own AI apps read and add to your list over MCP.

Status: early. The architecture is written. App code has not started.

## Read first

- [docs/architecture.md](docs/architecture.md): stack, layout and rules
- [docs/system-diagram.md](docs/system-diagram.md): how the parts connect
- [GLOSSARY.md](GLOSSARY.md): one word per idea
- [docs/agent-readiness.md](docs/agent-readiness.md): how changes land
- [docs/adr/](docs/adr/): decisions that are hard to reverse

## Develop

Requires Node 22 or later and pnpm 10.

```sh
pnpm install
pnpm check
```

`pnpm install` turns on a pre-push hook that runs `pnpm check`. Push to an `agent/<topic>` branch. CI moves `main` forward when every check passes.

## License

The core is [AGPL-3.0](LICENSE). `packages/contract` and the Claude Code plugin are MIT, so anyone can build a client.
