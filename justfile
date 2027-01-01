# List the recipes.
default:
    @just --list

# Install the locked dependencies.
setup:
    bun install --frozen-lockfile

# Serve the game at http://127.0.0.1:5197/.
run:
    bun run dev

# Write dist/.
build:
    bun run build

# Format sources.
fmt:
    bun run fmt

# Type-aware lint.
lint:
    bun run lint

# The short Tear runs, with a fixed seed.
test:
    bun run test

# What CI runs.
check:
    bun run format:check
    bun run lint
    bun run typecheck
    bun run build
    bun run test

# Many more Tear games, e.g. `just stress 7`.
stress seed="42" runs="400":
    node_modules/.bin/tear test test/password.tear.ts --seed {{seed}} --runs {{runs}}
    node_modules/.bin/tear test test/calm.tear.ts --seed {{seed}} --runs {{runs}}

# Play 24 drops with the careful bot.
odds:
    bun run odds

# Build, then check the deployment without publishing.
dry-run: build
    bun run dry-run
