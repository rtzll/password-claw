# How Password Claw is built

> **Spoilers.** This page explains the second half of the form.

After **Continue** the letters take a bow and jump back into the machine, because now you have to confirm your password. Win the same characters in the same order for the golden ticket. **Save your ticket** downloads a picture of it, without your email or password.

To see both endings without the work, run the dev server and add `?cheat` to the address. One press of Space wins the whole password.

## The parts

- `src/sim.js` is the whole game without any graphics. The claw hangs from a cable and its three fingers are hinged motors, so letters slip for physical reasons. The only thumb on the scale is the grip: it weakens on the way up and gets firmer after each miss in a row. The settings are in `TUNE`.
- `src/letters.js` rounds the letter outlines and paints them. A distance-to-edge map decides where enamel has chipped down to the wood.
- `scene/machine.js` models the case and claw in [Baku](https://github.com/anomalyco/baku). `scene/bake.js` bakes a wear map, bounced light and two reflection panoramas. `scene/room.js` renders the blurred room.
- `src/surface.js` turns the wear map into worn enamel, steel, brass and boards. One lamp stays live so the claw casts a moving shadow.
- `src/form.js` is the form, a real HTML form laid over two renders of a hanging board: one with everything off, one with everything lit. The page shows pieces of the lit one. `tools/board.py` paints the enamel, steel and lit glass, `scene/board.js` models and renders the board, and `scene/board.json` holds the layout both share with `src/style.css`. When you win a letter, the live scene photographs it for the password field.
- `src/boot.js` runs first. It shows the board and a still of the dark machine, then lights the bulbs as files and shaders load. `src/warm.js` compiles the shaders in the background so the page doesn't freeze.
- `src/show.js` runs both celebrations on the machine's own clock: the bulbs, the letters crossing from the page into the 3D scene, and the sign. `src/ticket.js` draws the ticket and its gold foil. With reduced motion on, letters and ticket simply appear in place. Add `?calm` to the address to see that version.
- `src/sound.js` synthesises every sound.

## Check it

```sh
node tools/odds.mjs 4            # 24 drops by a careful bot; add from=7 for different piles
node tools/odds.mjs 4 carry=60   # the same with a weaker grip
```

On 2026-12-26 the bot won 51 of 96 drops (53%; `from=` 0, 4, 8 and 12). It aims better than most people will.

Letters turn slippery when the claw lets go. Before that, about a quarter of the letters brought to the chute caught on a fingertip or its edge. Now 5 of 80 miss, because the claw held them off to one side.

`bun run test` plays the rules in random order with [tear](https://github.com/anomalyco/tear), pinned to 0.4.0. It needs Bun and takes under a minute on an M1 Pro. One test plays the normal version, the other the reduced-motion version with a long password. [test/game.js](../test/game.js) runs the real form, celebrations and physics without a screen. Games start with some letters already won and place the next ones in the claw, so grip and aim stay with `odds.mjs`. A failure prints the shortest way to repeat it. Add `--seed 7` for different games:

```sh
npx tear test test/password.tear.ts --runs 40 --seed 7
```

It checks that no letter is lost, only the claw wins letters, whatever it brings counts, the first password can always be won again, and an account needs an exact match.

For a full game in the browser, run this in the console on the dev server, then call `play()` for each drop:

```js
await import('/tools/play.js')
```

Add `?seed=5` to the address to repeat a pile and its colours.

## Rebuild the artwork

Needs the `ba` CLI (Baku 0.7.5) with a Cycles GPU, plus `uv`. The bake takes about two minutes on an M1 Pro. `--quick` runs a tiny test bake.

```sh
mkdir -p .work public
uv run --no-project --with fonttools --with brotli --with numpy --with scipy --with pillow python tools/glyphs.py
uv run --no-project --with numpy --with scipy --with pillow python tools/grain.py
node scene/build.mjs
command cp -f .work/machine.glb public/machine.glb
uv run --no-project --with numpy --with scipy --with pillow --with OpenEXR python tools/pack.py
```

For the form board alone:

```sh
uv run --no-project --with numpy --with scipy --with pillow python tools/board.py
node scene/build.mjs board
uv run --no-project --with pillow python tools/board_pack.py
```

After changing the machine, take a new loading still. The steps are at the top of `tools/still.mjs`.

`src/piles.json` holds seven starting piles that sit completely still. `node tools/odds.mjs --piles 1 20` searches for more. Regenerate them after changing the case or the letters.
