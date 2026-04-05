# Scribe

Scribe is a desktop-first Tauri shell for a local-first chat runtime. This MVP focuses on the UI layer: a Codex-style split view with a thread rail, a polished transcript surface, and a backend-ready composer.

## Stack

- Tauri v2
- React 19
- TypeScript
- Vite
- CSS Modules

## Development

```bash
bun install
bun run tauri dev
```

## Build

```bash
bun run build
bun run tauri build
```

## Low Disk Native Dev

If your system drive is tight on space, keep Rust build artifacts out of the repo:

```bash
CARGO_TARGET_DIR=/tmp/scribe-target bun run tauri dev
```
