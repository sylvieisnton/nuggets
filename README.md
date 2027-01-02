# Nuggets

A local browser-style web proxy built with SolidJS, TypeScript, SCSS and Vite.
The production app builds are obfuscated with `@sylvieisnton/merp`.
Production builds share seeded aliases for internal messages between the
controller, injected scripts and service worker. Deploy these files together.
The relay protocol and stored data formats are unchanged.

## Requirements

- Linux with Bun 1.5.0 or later
- `openssl`
- `rin-server` on `PATH`, or `RIN_SERVER_BIN` pointing at it

```sh
bun install --frozen-lockfile
```

## Commands

| Command                | Output                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------ |
| `bun run build`        | Normal obfuscated app in `dist/`                                                     |
| `bun run build:static` | Full proxy static build in `dist-static/` (only HTML, JS and CSS, each under 5 MB)   |
| `bun run build:single` | Single-file static build in `dist-single/index.html` and downloadable `nuggets.html` |
| `bun run preview`      | Serves `dist/` with Vite preview and the Rin plugin                                  |
| `bun run routes`       | Prints the active aliased route map                                                  |
| `bun run dev`          | Vite development server with hot reload and the Rin plugin                           |

`bun run preview` serves the normal build from `dist/` and relays Rin traffic at
an aliased path. It listens on `127.0.0.1:4173` by default. `bun run dev`
listens on `0.0.0.0:5173` by default so it is reachable from other hosts. Run
`bun run build` at least once before using `preview`.

The About page downloads the standalone single-file build as `nuggets.html`.
Run `bun run build:single` to generate it; the normal build copies a fresh
`dist-single/index.html` into its output as `nuggets.html` when it is available.
The static build does not offer this download. The dev and preview servers generate it on demand.

## Running a relay server for static builds

Static builds are plain HTML, JavaScript and CSS files. They need a separate Rin
relay server to provide the relay WebSocket endpoint and the short-lived relay
credentials. The Rin plugin in Vite provides both.

The static build embeds the aliased route names derived from
`NUGGETS_OBFUSCATION_SEED`. Use the same seed to build the static files and run
the server. Static builds default to the relay at `https://nugget.ing/`. Set
`NUGGETS_RELAY_URL` when building static files for a different relay origin. It
must be an HTTP(S) URL ending in `/`; the client converts it to `ws:`/`wss:` for
the relay connection.

### Local example

```sh
# 1. Build the normal obfuscated app (used by Vite preview).
bun run build

# 2. Build the full static proxy, pointing at the relay server.
NUGGETS_RELAY_URL=http://127.0.0.1:4173/ bun run build:static

# 3. Start Vite preview and its relay. The static page will be on port 8080.
bun run preview

# 4. In another terminal, preview the static build without starting another relay.
bun run preview --mode static-sw --port 8080

# Open http://127.0.0.1:8080/
```

For `dist-single`, use `--mode static-single` instead. The
single-file build has no service worker, so it fetches each page through the
relay, rewrites it, and runs it in a sandboxed frame. Most sites work, but
`dist-static` remains the more compatible option. Browsers require HTTPS (or
localhost) for the service worker used by `dist-static`.

The single-file build can also be opened directly with `file://`. The relay
accepts requests from any origin, including the opaque `Origin: null` sent by
local files, so no additional origin configuration is required.

### Public example

```sh
export NUGGETS_OBFUSCATION_SEED='replace-with-a-private-seed'
export NUGGETS_SHARED_HOST='rin.example.com'
export NUGGETS_RIN_DIR="$HOME/.local/share/nuggets-rin"
export RIN_SERVER_BIN=/usr/local/bin/rin-server

bun run build
NUGGETS_RELAY_URL='https://rin.example.com/' bun run build:static
bun run preview
```

The relay accepts relay credential requests and WebSocket connections from any
origin, so `dist-static/` can be served from any origin, including
`https://static.example.com/`. Serve the contents of `dist-static/` there and
reverse proxy `https://rin.example.com/` to `http://127.0.0.1:4173`. For
example, with Caddy:

```
rin.example.com {
    reverse_proxy 127.0.0.1:4173
}

static.example.com {
    root * /var/www/nuggets-static
    file_server
}
```

Copy the entire `dist-static/` directory. It contains `index.html`, JavaScript
and CSS. The scripts include the worker, WebAssembly and image data.

## Relay environment variables

| Variable                   | Used by                                        | Purpose                                                                                                                                                                                                      |
| -------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NUGGETS_OBFUSCATION_SEED` | Builds and server runtime                      | Seed for route, file and chunk aliases. Default: `nuggets`. Use the same value for every build and for the running server.                                                                                   |
| `NUGGETS_RELAY_URL`        | Static builds (`build:static`, `build:single`) | Public relay origin/prefix. Default: `https://nugget.ing/`. Must end in `/`.                                                                                                                                 |
| `NUGGETS_SHARED_HOST`      | Server runtime and build config                | Public host and optional port for the relay server, without `https://` or a trailing dot, for example `nugget.ing`. Required when exposing the server through a reverse proxy.                               |
| `NUGGETS_HOST`             | Server runtime (`dev`, `preview`)              | Address the Vite server binds to. Default: `0.0.0.0` for `dev`, `127.0.0.1` for `preview`. Set to a LAN address when another host terminates HTTPS and proxies to this server.                               |
| `NUGGETS_RIN_DIR`          | Server runtime                                 | Directory for the relay keys, certificate, generated `relay.json` and grants. Default: `~/.cache/nuggets/rin/preview` for `preview` or `~/.cache/nuggets/rin/dev` for `dev`. It must be outside the project. |
| `RIN_SERVER_BIN`           | Server runtime                                 | Path to `rin-server`. Default: `rin-server` from `PATH`.                                                                                                                                                     |

The preview server only listens on loopback by default. The dev server listens
on all interfaces unless `NUGGETS_HOST` is set. Keep the Rin runtime directory
private and back up its keys if you need the same relay identity later.
