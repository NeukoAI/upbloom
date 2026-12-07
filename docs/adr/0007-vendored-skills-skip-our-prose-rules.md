# Vendored skills skip our prose rules

`npx skills add emilkowalski/skills` copies 21 skills into `.claude/skills/` and pins each one by commit and hash in `skills-lock.json`. Their text is Emil Kowalski's. It uses em dashes on about 650 lines, and one helper script (`fix-layout-shift/scripts/shifts.cjs`) fails our Biome format and ESLint project setup.

Rewriting upstream text would break the hashes and turn every `npx skills update` into a hand merge. So the two prose and format rules step aside for vendored skills, and a new rule keeps those files honest.

- `scripts/check-words.py` skips `.claude/skills/<name>/` for every skill listed in `skills-lock.json`. Skills we write ourselves in `.claude/skills/` are still checked.
- `biome.json` and `eslint.config.js` leave out `.claude/skills`. Our own code never lives there.
- `scripts/guard-gates.sh` fails when a file in a vendored skill changes and `skills-lock.json` does not change in the same diff. Vendored skills move only through the installer.
- `scripts/prove-gates.sh` plants an em dash in a skill of our own and a hand edit to a vendored skill. Both must fail.

## Considered options

- Install as a Claude Code plugin through `.claude/settings.json`, like pstack and Matt Pocock's skills. Rejected for now: austin asked for the `npx skills` install, and the lock file pins an exact commit that a plugin marketplace does not.
- Strip the em dashes on install. Rejected: it breaks the lock hashes and every update.

## Consequences

The em dash rule no longer covers every tracked file. It covers every file we write. A skill that is forked to change its text must be removed from `skills-lock.json` first, and then it follows our rules like any other file.
