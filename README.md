# rig

Keeps a lane's lights on while nobody is in it: a heartbeat every minute, a status board, and
(next) a morning digest of what ran overnight.

```sh
cp .env.example .env   # set LANE_MARKER
pnpm install
pnpm dev               # http://localhost:8787
```

Working on it with an agent: start at [AGENTS.md](AGENTS.md).

## Export the digest preview

Start rig with `pnpm start` after setting `LANE_MARKER` in your local `.env`. In another shell,
export the rendered digest into a temporary directory outside the repository.

```sh
preview_dir=$(mktemp -d)
node scripts/export-preview.mjs http://localhost:8787 "$preview_dir/index.html"
```

For cleanup after review, restart rig with `env -u LANE_MARKER pnpm exec tsx src/server.ts`,
which skips loading `.env`. Keep the same lane ID if you configured one. Re-export and replace
the page at the same public HTTPS link. See [ADR 0003](docs/adr/0003-previews-are-public-and-short-lived.md).
