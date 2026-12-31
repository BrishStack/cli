# @brishstack/cli

One command for BrishStack projects: start one, add to it, run it, check it and upgrade it.

## Status

The first release is `0.1.0`. Until `1.0.0`, a minor release may change the commands.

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

## Development

```sh
npm install
npm test               # also builds a project from every template, with ../docs beside this repository
npm run build
npm run check:packed   # installs the packed packages, and starts, installs and builds every template
```

## Help and versions

- [Help and feedback](https://github.com/BrishStack/.github/blob/main/SUPPORT.md): tell us how it went, also when nothing broke
- [Versions](https://github.com/BrishStack/.github/blob/main/VERSIONING.md), [compatibility](https://github.com/BrishStack/.github/blob/main/COMPATIBILITY.md) and the [roadmap](https://github.com/BrishStack/.github/blob/main/ROADMAP.md)
- [Security](https://github.com/BrishStack/.github/blob/main/SECURITY.md): report a problem in private
- [Contributing](https://github.com/BrishStack/.github/blob/main/CONTRIBUTING.md) and [who decides](https://github.com/BrishStack/.github/blob/main/GOVERNANCE.md)

## License

[MIT](LICENSE)
