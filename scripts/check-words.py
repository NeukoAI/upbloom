"""Fails on em dashes anywhere tracked, and on GLOSSARY Avoid words in source code.

Skills vendored by `npx skills` (listed in skills-lock.json) are upstream text and are skipped.
"""

import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE_DIRS = ("apps/", "packages/", "plugins/")
SOURCE_EXTS = {".ts", ".tsx", ".swift", ".sql"}
TEXT_EXTS = SOURCE_EXTS | {".md", ".json", ".yml", ".yaml", ".js", ".cjs", ".sh", ".py"}
EM_DASH = chr(0x2014)
SKIP_FILES = {"LICENSE", "pnpm-lock.yaml"}

ENFORCED_AVOID = [
    "quest", "quadrant", "pillar", "vocation", "meta-type", "archetype", "streak",
    "auto-complete", "auto-done", "mood log", "hosted agent", "AI coach",
    "action item", "self-reported", "daily progress", "vacation mode",
]


def tracked(paths: list[str]) -> list[pathlib.Path]:
    if paths:
        return [ROOT / p for p in paths]
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True)
    return [ROOT / line for line in out.stdout.splitlines()]


def vendored_skill_dirs() -> tuple[str, ...]:
    lock = ROOT / "skills-lock.json"
    if not lock.is_file():
        return ()
    return tuple(f".claude/skills/{name}/" for name in json.loads(lock.read_text())["skills"])


def avoid_words() -> list[str]:
    glossary = (ROOT / "GLOSSARY.md").read_text()
    listed = {
        w.strip().lower()
        for line in glossary.splitlines() if line.startswith("_Avoid_:")
        for w in line.removeprefix("_Avoid_:").split(",")
    }
    missing = [w for w in ENFORCED_AVOID if w.lower() not in listed]
    if missing:
        sys.exit(f"check-words: {missing} are enforced but no longer listed under _Avoid_ in GLOSSARY.md")
    return ENFORCED_AVOID


def pattern(term: str) -> re.Pattern[str]:
    parts = re.split(r"[ -]", term)
    first, rest = parts[0], parts[1:]
    head = f"(?:(?<![A-Za-z]){first.lower()}|{first[0].upper()}{first[1:].lower()}|(?<![A-Za-z]){first.upper()})"
    tail = "".join(f"[ _-]?[{p[0].lower()}{p[0].upper()}]{p[1:].lower()}" for p in rest)
    return re.compile(head + tail + r"(?:s|es)?(?![a-z])")


def main() -> int:
    terms = [(t, pattern(t)) for t in avoid_words()]
    vendored = vendored_skill_dirs()
    problems: list[str] = []
    for path in tracked(sys.argv[1:]):
        rel = path.relative_to(ROOT).as_posix()
        if rel.startswith(vendored) or path.name in SKIP_FILES:
            continue
        if path.suffix not in TEXT_EXTS or not path.is_file():
            continue
        for n, line in enumerate(path.read_text(errors="ignore").splitlines(), 1):
            if EM_DASH in line:
                problems.append(f"{rel}:{n}: em dash. Use a period, comma or colon.")
            if rel.startswith(SOURCE_DIRS) and path.suffix in SOURCE_EXTS:
                for term, rx in terms:
                    if rx.search(line):
                        problems.append(f"{rel}:{n}: '{term}' is under Avoid in GLOSSARY.md. Use its glossary term.")
    for p in problems:
        print(p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
