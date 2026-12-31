<img src="https://raw.githubusercontent.com/BrishStack/cli/main/logo/cli-icon.svg" alt="" width="72" height="72">

# @brishstack/cli

One command for BrishStack projects: start one, add to it, run it, check it and upgrade it.

[![npm version](https://img.shields.io/npm/v/@brishstack/cli)](https://www.npmjs.com/package/@brishstack/cli)
[![Checks](https://github.com/BrishStack/cli/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/BrishStack/cli/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/npm/l/@brishstack/cli)](https://github.com/BrishStack/cli/blob/main/LICENSE)

[Documentation](https://docs.brishstack.com/cli) · [Get started](https://docs.brishstack.com/start)

## Start a project

```sh
npm create brishstack@latest
```

It asks for a template and what to add. To give the answers yourself:

```sh
npm create brishstack@latest my-shop -- --template app --extras router,ui --theme-color jade
```

| Template | What you get |
| --- | --- |
| `app` | Vite, `js` and `css`. Extras: `router`, `ui`, `primitives`, `icons`, `store` |
| `minimal` | Vite and `js`, nothing else. Takes the same extras |
| `docs` | a site from Markdown, with `press` |
| `html` | one HTML page with `css`, no bundler |
| `library` | a TypeScript package with tests |

The colour (`--theme-color`, or `--theme-code` from the Theme Builder) is for the `ui` extra.

## In a project

```sh
npm install --save-dev @brishstack/cli
npx brishstack
```

| Command | What it does |
| --- | --- |
| `brishstack` | a menu of the commands |
| `create [dir]` | starts a new project |
| `add [names...]` | installs packages (`router`) or copies components (`ui/dialog`), and sets up `tsconfig.json`, Vite and your stylesheet |
| `dev` | runs the project with Vite, `bspress` or `bscss`, with shortcuts: `o` opens it, `r` restarts it, `?` lists the rest |
| `doctor [--fix]` | checks versions and settings |
| `upgrade [--check]` | brings all `@brishstack/*` packages to their newest version together |
| `icons [query]` | finds icons and logos, from the installed `@brishstack/icons` |
| `theme [action]` | `init`, `apply`, `import`, or `studio` for the Theme Builder |
| `info` | the versions that are installed |
| `ui`, `css`, `press`, `compile` | run `bsui`, `bscss`, `bspress` and `bsc` of this project |

`bstack` is the short name. `--json` gives the output of `create`, `add`, `dev`, `doctor`, `upgrade`, `icons`, `theme` and `info` to a script.

`add` also works in a project with React, Preact, Vue, Solid, Svelte or Angular. It leaves the JSX settings of those alone, and says so when you add `ui` or `js`, which work in BrishStack only. Take `primitives` and `router` there.

## Limits

- It never fetches the command of a package that is not installed: `bscss` and `bsc` are other people's packages on npm. It tells you what to install.
- `add` changes a Vite config only when it has a plain `plugins: [...]` list, and a `tsconfig.json` only when it has no comments.
- Not tried on Windows.

## Status

Version `0.x`: the API can still change in a minor release, and the [changelog](https://github.com/BrishStack/cli/blob/main/CHANGELOG.md) says how. Every change is tried by making a project from each template. See [versions](https://github.com/BrishStack/.github/blob/main/VERSIONING.md) and [compatibility](https://github.com/BrishStack/.github/blob/main/COMPATIBILITY.md).

## Help and contributing

- Questions, problems and ideas: [how to get help](https://github.com/BrishStack/.github/blob/main/SUPPORT.md)
- Security problems: [report them in private](https://github.com/BrishStack/.github/blob/main/SECURITY.md)
- Changes: [how to contribute](https://github.com/BrishStack/.github/blob/main/CONTRIBUTING.md)

## Development

```sh
npm install
npm test               # also builds a project from every template, with ../docs beside this repository
npm run build
npm run check:packed   # installs the packed packages, and starts, installs and builds every template
```

## License

[MIT](https://github.com/BrishStack/cli/blob/main/LICENSE)
