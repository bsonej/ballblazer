# BallBlazer

A browser recreation of the 1985 first-person Grid sport, with cleaner modern graphics, local split-screen, droid opponents, and online multiplayer.

This is an unofficial fan project and is not affiliated with Lucasfilm, Atari, or Epyx.

Current version: **Beta 1.31** (beta version 1, intermediate 3, bugfix 1).

## Play

```bash
npm install
npm run dev
```

Open the local URL printed by Vite, usually [http://localhost:5173](http://localhost:5173).

- **Play vs Droid**: split-screen match against a computer Rotofoil
- **Local 2 Player**: same machine, split screen
- **Play vs 3 Droids**: four-player match against computer Rotofoils
- **Online Multiplayer**: Quick Match, Create Room, or Join Room for online 1v1
- **Watch Droids / Watch 4 Droids**: attract-mode demos

## Controls

| Action | Purple | Orange |
| --- | --- | --- |
| Move | WASD | Arrow keys |
| Fire / steal | Space | Enter |

Phones and tablets use touch controls or a gamepad. Computers use the keyboard, mouse, or a gamepad. On a computer, drag the mouse to move and click to fire. Online and vs Droid also accept arrow keys and the first connected gamepad. Press `M` to mute, `Esc` to return to the menu.

Song of the Grid plays on the menu, Game Start plays when a match begins, Goal Jingle #2 plays for goals during the match, Goal Jingle #1 plays for the winning goal before the song fades back in, and the overtime clip plays once when a tied regulation match goes to overtime. The match background loop is `sounds/bbloop.m4a`. Other match effects such as the buzz, shot, capture, steal, bounce, wall hit, Rotosnap, and faceoff are taken from the Atari 7800 gameplay recording.

## Rules

Pilot a Rotofoil across the curved checkerboard Grid. The craft automatically Rotosnaps to face the Plasmorb, or the opposing Goalbeams once the ball is captured. Push the Plasmorb through the moving Goalbeams to score:

- 1 point for a close-in goal, including carrying the Plasmorb through the Goalbeams
- 2 points when the Goalbeams are still visible
- 3 points on an over-the-horizon shot

The combined score never exceeds 10, so later goals steal points. Fire beside a carrier to knock the Plasmorb loose; it ejects on a random heading in the 180° arc the thief is facing. Goalbeams shrink after every score. A regulation match lasts three minutes; a tie goes to one 30-second overtime. The next score wins, and a still-tied overtime is a draw.

Once in a while a blocky storm cloud drifts in from off the Grid and throws a shadow over about a tenth of the field. The first time a Rotofoil enters that shadow, lightning paralyzes it for five seconds. The storm appears at most once per match.

## Production

```bash
npm run build
npm start
```

The game server listens on port `3001` by default, or `PORT` if set.

## GitHub Pages

The static client is published from `main` at [https://bsonej.github.io/ballblazer/](https://bsonej.github.io/ballblazer/).

Local split-screen, droid matches, and attract mode work on GitHub Pages. Online rooms there still need the Node WebSocket server from `npm start`.

## Cloudflare Pages

The Cloudflare deploy is at [https://ballblazer.pages.dev/](https://ballblazer.pages.dev/). It serves the same static client and hosts `/ws` on a Durable Object, so online rooms work without a separate Node process.
