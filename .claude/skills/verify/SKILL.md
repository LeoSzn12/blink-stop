---
name: verify
description: Play Blink Stop like a customer and try to break it, then report what worked and what broke with pictures. Use before saying any change to the game is done, after a change goes live, or when asked to check, test or verify Blink Stop.
---

# Verify Blink Stop

Proof before "done". The check opens the game on a phone-sized screen with a drawn player, plays every game to its results, tries to break it, counts blinks, and writes a report with pictures. It changes nothing, sends nothing and saves nothing outside its own browser.

## Run it

It needs Chrome, the project's packages and, for the live site, the open internet, so it normally runs on GitHub:

```sh
gh api -X POST repos/LeoSzn12/blink-stop/actions/workflows/candidate-checks.yml/dispatches \
  -f ref=YOUR_BRANCH -f 'inputs[self_check]=built'   # or live, for www.playblinkstop.com
```

`built` checks your branch before it is merged. `live` checks the site players use. Add `-f 'inputs[only]=break,counts'` to run some of the groups. Six computers share the checks, so it takes a few minutes.

On a computer that has the packages already: `node .claude/skills/verify/self-check.mjs --target=built`, after `npm run build`. Installing the packages there needs the owner's yes.

The report, `results.json` and the picture boards are in the run's `self-check` files. If you can't download those, the last job's log holds them as `FILE name part base64` lines: join the parts in order and decode.

## What it does

| Group | What happens |
|---|---|
| `rounds` | Every game a player can reach, from home to results and back: Balloon Pop, Daily, Blink Rush, Don't Blink, Sharpeye, Blink Slice, Precision, Gas Pump, Flash, Blink Beat, Stare-Down, Jokes, the New Year countdown, Pass the Phone, a friend's race link, the scoreboard, a computer screen |
| `break` | Camera refused, missing, busy, ignored or unplugged; face out of the picture; another app or a closed page mid-round and mid-party; tapping too fast; a tiny phone; no internet; a slow phone; slow Wi-Fi |
| `counts` | 20 quick blinks, 30 seconds without one, 12 laughs that squeeze the eyes a little more each time |
| `real` | The same ideas with the real eye tracker looking at a drawn 3D head that turns and blinks |

`rounds`, `break` and `counts` swap the eye tracker for a stand-in, so they test the game and not how well it sees. `real` tests the tracker, but slowly: GitHub's computers have no graphics chip, so they look at the eyes about 8 to 11 times a second where a phone manages about 30. A `real` failure below 15 looks a second is written down as "couldn't tell", not as broken. Run it again before believing it.

## Report it

1. Read the report and **look at every picture board**. A check can pass on a screen that looks wrong.
2. Before you call something broken, play that step again by hand or read the code. The check itself can be wrong; fix the check then.
3. List what broke first, most serious first, in a player's words. Then what worked, in one line.
4. Compare with the job's target from `docs/TARGETS.md`.
5. Say what it can't prove, every time.
6. Suggest fixes. Don't make them unless the job asked for them.

## What it cannot prove

The player and the camera are drawings and the phone is a computer pretending. It can't tell whether:

- real faces, glasses, dark rooms and different eyes are read well
- Sharpeye's aim feels right in the hand
- a real phone gets hot, slow or low on battery
- the sound, the vibration and the real share sheet work
- iPhone Safari or the iPhone app behaves the same (this is Chrome)

Never write "tested" without saying "with a drawn face". For the rest, ask the owner to play and name the one thing to look for.

## Keep it current

A new game gets a line in `rounds` in `self-check.mjs`. A bug a player finds gets a check that fails first. The games tell the check what they show through `window.blinkGameState`, which exists only with `#debug` in the address.
