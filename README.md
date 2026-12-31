# Nuggets

A local browser-style web proxy built with SolidJS, TypeScript, SCSS and Vite.
The production builds and the built-in server are obfuscated with
`merp-obfuscator`.

## Requirements

- Linux with Bun 1.5.0 or later
- `openssl`
- `rin-server` on `PATH`, or `RIN_SERVER_BIN` pointing at it

```sh
bun install --frozen-lockfile
```

## Commands

| Command                | Output                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `bun run build`        | Normal obfuscated app in `dist/`                                                         |
| `bun run build:static` | Full proxy static build in `dist-static/` (`index.html` plus the obfuscated root worker) |
| `bun run build:single` | Single-file HTML/plain-text static build in `dist-single/index.html`                     |
| `bun run build:server` | Obfuscated server in `dist-server/start.js`                                              |
| `bun run preview`      | Runs `build:server`, then starts `dist-server/start.js --preview`                        |
| `bun run routes`       | Prints the active aliased route map                                                      |
| `bun run dev`          | Development server with un-obfuscated source and hot reload                              |

`bun run preview` serves the normal build from `dist/` and relays Rin traffic at
an aliased path. It listens on `127.0.0.1:4173` by default. Run
`bun run build` at least once before using `preview`.

## Running a relay server for static builds

Static builds are plain HTML and JavaScript files. They need a separate Rin
relay server to provide the relay WebSocket endpoint and the short-lived relay
credentials. The built-in obfuscated server provides both.

The static build embeds the aliased route names derived from
`NUGGETS_OBFUSCATION_SEED`. Build the static files and the server with the same
seed. Static builds default to the relay at `https://rin.sylvieon.dev/`. Set
`NUGGETS_RELAY_URL` when building static files for a different relay origin. It
must be an HTTP(S) URL ending in `/`; the client converts it to `ws:`/`wss:` for
the relay connection.

### Local example

```sh
# 1. Build the normal obfuscated app (used by Vite preview).
bun run build

# 2. Build the full static proxy, pointing at the relay server.
NUGGETS_RELAY_URL=http://127.0.0.1:4173/ bun run build:static

# 3. Run the obfuscated relay server. The static page will be on port 8080.
NUGGETS_STATIC_ORIGINS=http://127.0.0.1:8080 bun run preview

# 4. In another terminal, serve the static files.
python3 -m http.server 8080 --directory dist-static

# Open http://127.0.0.1:8080/
```

For `dist-single`, serve `dist-single/` instead and open its `index.html`. The
single-file build only displays HTML and plain-text pages; use `dist-static` for
the full proxy. Browsers require HTTPS (or localhost) for the service worker
used by `dist-static`.

The single-file build can also be opened directly with `file://`. Browsers send
`Origin: null` for those pages, so add the literal `null` to
`NUGGETS_STATIC_ORIGINS` (for example `NUGGETS_STATIC_ORIGINS=null`) to allow
them to fetch relay credentials and open the relay WebSocket. Only enable this
when you intend to support local `file://` builds, because every opaque origin
presents the same `null` origin.

### Public example

```sh
export NUGGETS_OBFUSCATION_SEED='replace-with-a-private-seed'
export NUGGETS_STATIC_ORIGINS='https://static.example.com'
export NUGGETS_SHARED_HOST='rin.example.com'
export NUGGETS_RIN_DIR="$HOME/.local/share/nuggets-rin"
export RIN_SERVER_BIN=/usr/local/bin/rin-server

bun run build
NUGGETS_RELAY_URL='https://rin.example.com/' bun run build:static
bun run preview
```

The origin serving `dist-static/` must be listed in `NUGGETS_STATIC_ORIGINS`.
Then serve the contents of `dist-static/` from `https://static.example.com/`
and reverse proxy `https://rin.example.com/` to `http://127.0.0.1:4173`. For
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

Copy the entire `dist-static/` directory. It contains `index.html` and the
obfuscated worker file with an aliased name.

## Relay environment variables

| Variable                   | Used by                                        | Purpose                                                                                                                                                                                                                                            |
| -------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NUGGETS_OBFUSCATION_SEED` | Builds and server runtime                      | Seed for all route, file, chunk and server aliases. Default: `nuggets`. Use the same value for every build and for the running server.                                                                                                             |
| `NUGGETS_RELAY_URL`        | Static builds (`build:static`, `build:single`) | Public relay origin/prefix. Default: `https://rin.sylvieon.dev/`. Must end in `/`.                                                                                                                                                                 |
| `NUGGETS_STATIC_ORIGINS`   | Server runtime                                 | Comma-separated exact origins allowed to fetch relay credentials and open the relay WebSocket. Public origins must use `https`; `http` is accepted only for `localhost`, `127.0.0.1` and `[::1]`. Use the literal `null` to allow `file://` pages. |
| `NUGGETS_SHARED_HOST`      | Server runtime and build config                | Public host and optional port for the relay server, without `https://` or a trailing dot, for example `rin.sylvieon.dev`. Required when exposing the server through a reverse proxy.                                                               |
| `NUGGETS_HOST`             | Server runtime (`dev`, `preview`)              | Address the Vite server binds to. Default: `127.0.0.1`. Set to a LAN address when another host terminates HTTPS and proxies to this server.                                                                                                        |
| `NUGGETS_RIN_DIR`          | Server runtime                                 | Directory for the relay keys, certificate, generated `relay.json` and grants. Default: `.cache/rin/preview` for `preview` or `.cache/rin/dev` for `dev`.                                                                                           |
| `RIN_SERVER_BIN`           | Server runtime                                 | Path to `rin-server`. Default: `rin-server` from `PATH`.                                                                                                                                                                                           |

The server only listens on loopback. Keep the Rin runtime directory private and
back up its keys if you need the same relay identity later.
