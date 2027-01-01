# Password Claw

A sign-up form where you can't type your password. You win it, one wooden letter at a time, from an arcade claw machine.

**[Create your account](https://password-claw.christianrotzoll.com/)** · [Watch with sound · 26 seconds](docs/demo.mp4) · [Run it locally](#run-it-locally)

[![A claw lifts a wooden S, loses it, then wins the letters of LETME1N! one by one.](docs/demo.gif)](docs/demo.mp4)

## How to sign up

|                         | Keyboard                        | Touch or mouse |
| ----------------------- | ------------------------------- | -------------- |
| Move the claw           | Arrows or WASD                  | Drag           |
| Drop it                 | Space                           | Red button     |
| Return your last letter | Backspace in the password field | **Put back**   |

You need eight characters with a number and a symbol. The claw drops things, but its grip gets a little firmer after every miss. Do it all correctly and there's a golden ticket in it for you.

Follow the instructions on the machine. All three of them.

Nothing you enter is sent or stored. It isn't a real account, and you shouldn't use the password anywhere.

## Run it locally

You need [Bun](https://bun.sh/) 1.5, Node 22.18 or newer and a browser with WebGL 2.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [localhost:5197](http://127.0.0.1:5197/). `bun run build` writes a static site to `dist/`.

With [just](https://github.com/casey/just), `just setup` installs the locked dependencies and `just run` starts the dev server. `just check` runs the CI checks: formatting, type-aware lint, types, build and seeded tests. Use `just fmt` to apply formatting, `just lint` to lint, `just build` to generate the site and `just dry-run` to check the deployment without publishing.

`just test` (or `bun run test`) replays two regressions and plays 40 games per motion setting with [Tear](https://github.com/anomalyco/tear). It checks that no letter is ever lost, that only the claw can win one and that the form can always be completed. `just stress 42` runs 400 games per setting. Pass another seed to explore different games.

## How it works

The claw hangs from a simulated cable and its three fingers are hinged motors, so letters slip for physical reasons. Every sound is synthesized in the browser. The machine, letters, textures and the room behind it are all generated from code in this repo.

[How it's built](docs/how-it-works.md) covers the physics, the artwork and how to rebuild it. **It gives away the ending**, so sign up first.

## Deploy

[Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) watches `main`. On each push it runs `bun run test && bun run build`, then `bun run deploy` publishes `dist/` to [password-claw.christianrotzoll.com](https://password-claw.christianrotzoll.com/). GitHub Actions runs the same checks.

## Limits

- The download is about 6 MB.
- The page lowers its resolution when frames run slow. It has been checked in a desktop browser and an emulated phone.
- With reduced motion turned on, letters and celebrations appear in place.

## About the trailer

It uses the game's own scene, form, physics and sounds with an added score. The slip is a real drop. For the quick run of wins, the letters were placed in the claw. A careful bot wins about half its drops, and each takes about eight seconds.

## License

[MIT](LICENSE). The lettering is Archivo and Archivo Black under the SIL Open Font License. [Third-party notices](public/NOTICE.txt).
