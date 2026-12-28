# `@brishstack/cli`

The unified CLI for BrishStack projects (`brishstack` / `bstack`) and starter scaffolding (`create-brishstack`).

## Commands

| Command | Purpose |
| --- | --- |
| `brishstack` | Interactive command menu (TTY) or help |
| `create [dir]` | Scaffold a new BrishStack project (`app`, `minimal`, `docs`, `html`, `library`) |
| `add [items...]` | Add `@brishstack/*` packages or UI components with config auto-wiring |
| `dev` | Interactive dev hub wrapping Vite, `bspress dev`, or `bscss --watch` |
| `doctor [--fix]` | Check versions, `tsconfig.json`, Vite plugins, and CSS theme markers |
| `upgrade [--check]` | Plan and run lockstep upgrades for `@brishstack/*` packages |
| `icons [query]` | Search the 304 icons and 32 brand logos |
| `theme [action]` | Manage UI themes (`init`, `apply`, `import`, `studio`) |
| `info [--json]` | Show Node, platform, package manager, and installed package info |
| `ui` / `css` / `press` / `compile` | Forward directly to `bsui`, `bscss`, `bspress`, and `bsc` |

## Development

```sh
npm install
npm run build
npm test
npm run typecheck
npm run check
```
