# Blink Stop

A free game played by blinking at the camera: www.playblinkstop.com and an iPhone app.

## Every job
1. **Start with a target.** One measurable line before any work, as in [docs/TARGETS.md](docs/TARGETS.md).
2. **Prove it before saying "done".** Run the [`verify`](.claude/skills/verify/SKILL.md) skill: it plays the game like a customer and tries to break it. Report what worked, what broke and what it can't prove.
3. **Stop before going live.** Merging to `main` puts the change on the live site for everyone, so merging, going live and every App Store step wait for the owner's yes to that step.

## Good to know
- `src/` is the game. `www/` is its published copy and must match: `npm run build` copies it and stamps `www/service-worker.js`.
- The iPhone app carries its own copy, so a site change reaches it only in a new build.
- The installed packages, tests and builds run on GitHub (`.github/workflows/candidate-checks.yml`).
- Camera pictures and scores never leave the player's device. Keep it that way.
