# qzachh/skills

A collection of Claude Code skills I've built while working on
[HyperArch](https://hyperarch.co) and other projects. Each skill is a
self-contained folder with a `SKILL.md` and everything the skill needs to
do its job.

## Skills in this collection

| Skill | What it does | Install |
|-------|--------------|---------|
| [`pagespeed-optimizer`](./pagespeed-optimizer) | Phased, verification-gated PageSpeed Insights optimisation. Guides image → font → JavaScript fixes with checks between phases to avoid regressions. Encodes lessons from a real 27 → 80 score journey. | `npx degit qzachh/skills/pagespeed-optimizer .claude/skills/pagespeed-optimizer` |

More coming — GA4 analysis, Google Ads audit, and others will land in this
same repo as they stabilise.

## Installation

### Option 1: Install one skill only (recommended for most users)

Use [`degit`](https://github.com/Rich-Harris/degit) to pull a single skill
without cloning the whole collection:

```bash
# Project-level install
npx degit qzachh/skills/pagespeed-optimizer .claude/skills/pagespeed-optimizer

# User-global install (every Claude Code session gets it)
npx degit qzachh/skills/pagespeed-optimizer ~/.claude/skills/pagespeed-optimizer
```

`npx degit` ships with Node — no installation needed. It downloads a
snapshot of the folder without any git history, so the target is clean
and self-contained.

### Option 2: Clone the whole collection with symlinks

If you want *all* skills in this repo and plan to follow updates:

```bash
# Clone the collection somewhere stable
git clone https://github.com/qzachh/skills.git ~/qzachh-skills

# Symlink each skill you want into ~/.claude/skills/
ln -s ~/qzachh-skills/pagespeed-optimizer ~/.claude/skills/pagespeed-optimizer

# To update later:
cd ~/qzachh-skills && git pull
```

Symlinks keep the skill live-linked to the collection, so a `git pull`
picks up fixes immediately.

### Option 3: Manual copy

```bash
git clone https://github.com/qzachh/skills.git /tmp/skills
cp -r /tmp/skills/pagespeed-optimizer ~/.claude/skills/pagespeed-optimizer
rm -rf /tmp/skills
```

## How Claude Code finds skills

Claude Code scans `~/.claude/skills/*/SKILL.md` (user-global) and
`<project>/.claude/skills/*/SKILL.md` (project-level). The skill's
directory name becomes its invocation name. Whichever install method you
pick, the end state is the same: a `pagespeed-optimizer/` folder under
one of those `skills/` directories.

## Background

I started publishing these skills after going through a real
performance-optimisation project where an AI agent drove my site's
PageSpeed score from 27 → 80 over 6 iterations — including two
regressions along the way. The codified approach (do one phase at a
time, verify before continuing, name the traps explicitly) became the
first skill in this repo. The rest are in the same spirit: tools shaped
by actually running into the walls they describe.

## Contributing

Issues and PRs welcome. If you use a skill and hit a failure mode that
isn't captured in its `references/`, open a PR or an issue with the
details — skills improve fastest when their regression patterns come
from the field.

## License

MIT — see [`LICENSE`](./LICENSE). Applies to every skill in this
repository.
