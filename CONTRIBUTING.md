# Contributing

```sh
pnpm install
pnpm test
pnpm build
```

Use `pnpm version patch/minor/major` to release. It runs lint, format, types,
tests and build, regenerates CHANGELOG.md with git-cliff, then pushes the
version tag, which triggers the publish workflow. The workflow publishes to npm
by trusted publishing (OIDC, no stored token) and creates the GitHub release
from that version's CHANGELOG.md section.

`test/data/stanzas.maf.gz.tai` is written by hand: `taffy index` refuses a MAF
whose reference row is on the `-` strand, which the fourth stanza is.
