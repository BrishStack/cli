<img src="https://raw.githubusercontent.com/BrishStack/cli/main/logo/cli-icon.svg" alt="" width="72" height="72">

# create-brishstack

Starts a new BrishStack project.

[![npm version](https://img.shields.io/npm/v/create-brishstack)](https://www.npmjs.com/package/create-brishstack)
[![Checks](https://github.com/BrishStack/cli/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BrishStack/cli/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/npm/l/create-brishstack)](https://github.com/BrishStack/cli/blob/main/LICENSE)

[Documentation](https://docs.brishstack.com/cli) · [Get started](https://docs.brishstack.com/start)

```sh
npm create brishstack@latest
```

It asks what it needs. To give the answers yourself, put them after `--`:

```sh
npm create brishstack@latest my-shop -- --template app --extras router,ui
```

| Template | What you get |
| --- | --- |
| `app` | an app with components and styles. Extras: `router`, `ui`, `primitives`, `icons`, `store` |
| `minimal` | components only |
| `docs` | a documentation site from Markdown |
| `html` | one HTML page with styles |
| `library` | a TypeScript package with tests |

This package only starts [`@brishstack/cli`](https://www.npmjs.com/package/@brishstack/cli), which also adds packages, runs, checks and upgrades your project.

## License

[MIT](https://github.com/BrishStack/cli/blob/main/LICENSE)
