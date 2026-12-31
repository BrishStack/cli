# Releasing

npm cannot unpublish a version after 72 hours, and a version number is never used twice.

Two packages are published from here, with one version: `@brishstack/cli`, and `create-brishstack`, which only starts it for `npm create brishstack`.

## Before any release

The latest CI run on `main` is green in every job. A release is never pushed on a red or partial run.

New projects ask for the versions in `src/templates/index.ts`. After a minor release of the other packages (0.1 to 0.2), raise `OURS` there and release the CLI too, or new projects start with the old ones.

## The first release (0.1.0)

npm allows Trusted Publishing only for a package that exists, so the first version is published by hand from a terminal with your security key.

1. Wait until every other package is on npm: a new project installs them.
2. Run `npm run version-packages`, commit the result with `git commit -s`, and push to `main`. Wait for CI, and see that `check:packed` ran in it.
3. Make the repository public on GitHub. **This cannot be taken back in practice**: it must be public before publishing so npm package pages can link to it.
4. From a clean checkout of that commit, with no other repository of BrishStack beside it, so that the check installs from npm:

   ```sh
   npm ci && npm run build && npm run check:packed
   npm login
   npm publish --access public --provenance=false
   npm publish ./create-brishstack --access public --provenance=false
   ```

5. Try it as a user would, in an empty folder: `npm create brishstack@latest`.
6. Let CI publish from now on:

   ```sh
   for name in @brishstack/cli create-brishstack; do
     npm trust github $name --file release.yml --repository BrishStack/cli --allow-publish
     npm access set mfa=publish $name
   done
   ```

7. `git tag v0.1.0 && git push origin v0.1.0`.

## Every release after that

1. Each pull request that changes the package adds a changeset (`npm run changeset`).
2. Run `npm run version-packages`, commit with sign-off, and push to `main`.
3. When CI passes, the release workflow publishes both with provenance and tags them. The changelog becomes the release notes on GitHub.
