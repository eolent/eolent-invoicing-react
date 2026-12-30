# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.

## What this repository is

The React implementation of the **Invoicing** add-on module of Eolent (hub [ADR 0013](https://github.com/eolent/eolent/blob/main/docs/adr/0013-add-on-modules.md)): one npm package, `@eolent/invoicing`. The specification lives in the hub, [eolent/eolent](https://github.com/eolent/eolent): the PRD `docs/prd/invoicing.md`, the frontend conventions (ADR 0010) and the other ADRs. The backend is [eolent-invoicing-dotnet](https://github.com/eolent/eolent-invoicing-dotnet). The kit the screens are built on (`@eolent/api-client`, `core`, `shell`, `ui`) is [eolent-react](https://github.com/eolent/eolent-react); its `AGENTS.md` describes the kit and the rules the module's screens follow (the sections "The Parties screens" and "The Invoicing screens": the browser computes no money, and the totals are the backend's preview).

## Layout

```
package.json                  root scripts and the pinned tools (private, never published)
pnpm-workspace.yaml           workspace: packages/*
tsconfig.base.json            shared strict compiler options
eslint.config.js, vitest.config.ts, .prettierrc.json
allowed-licenses.json         licences ADR 0005 allows; used by the CI licence scan
scripts/                      build, pack check, consumer test, licence scan, release gate, API refresh, the kit from main (nightly)
tests/                        repository-level tests: the messages of the module, the README coverage, the licence helpers
packages/invoicing/             the package
  openapi/invoicing.v1.json     the copy of eolent-invoicing-dotnet's golden OpenAPI description (openapi/invoicing.v1.json: Invoicing and Parties)
  scripts/generate.ts         generates src/generated from it
  src/api.ts                  createInvoicingClient and the InvoicingClient type
  src/generated/              generated, never edited
```

## The kit and the backend

- The kit is a **peer dependency** (`>=0.2.0-alpha.6 <0.3.0`): an application has one copy of the kit and of its React contexts (access, tenant, the shell), and the screens must use that one. The devDependencies pin the kit release the package is built and tested against. A version of `@eolent/invoicing` supports one kit minor while the major version is `0`.
- Something the screens need from the kit is a change in eolent-react first, released, then taken here by raising the devDependencies (and the peer range when the minor changes).
- **The API types** come from `packages/invoicing/openapi/invoicing.v1.json`, a verbatim copy of `openapi/invoicing.v1.json` of eolent-invoicing-dotnet at the release of the same version. Take a newer one with `pnpm api:refresh <path or URL>`, then `pnpm api:generate`, and commit both. `pnpm api:check` (in CI) fails when the generated files are not what the description generates.
- One version for all of Eolent (hub ADR 0024): the module is released with every kit release, with the kit's version, even when nothing in it changed, and its .NET and React implementations release together. A fix between two kit releases takes the kit's version with one more number (`0.2.0-alpha.6.1`), which sorts after it and before the next kit release. The kit devDependencies pin that release.

## Checks before proposing a change

```bash
pnpm install
pnpm check            # typecheck, lint, format check, generated API types, tests
pnpm scan:licences    # runtime dependency licences
pnpm check:packages && pnpm check:consumer   # the package as it will be published, installed with the kit from npm
```

CI runs the same on every pull request (`check`, `packages`, `licences`, and `DCO sign-off`). Every night, `.github/workflows/kit-main.yml` runs the type check, lint, tests and pack check against the kit packed from eolent-react's main branch, so a kit change that breaks the screens shows before the kit is released; when it fails, fix the screens here or the kit there before the next kit release. It does not run `format:check`, `api:check` or `check:consumer`, which do not depend on the kit's sources (the consumer smoke installs the kit from npm). The job also runs on a pull request that changes it, against kit main: a red result there can come from the kit, not from the pull request. Releases: [`docs/releasing.md`](docs/releasing.md).

## Money and days in the screens

The browser computes no money, with two exceptions that the PRD asks of a screen (IP1): what is still missing to the grand total in a schedule of instalments, and the split of the total into monthly amounts. Both use whole hundredths in `bigint` (`src/amounts.ts`); do not add another computation without the PRD asking for it. A day the backend asks the person for (`asOf`) is their local one (`src/dates.ts`).

## Rules

1. TypeScript strict. Do not weaken `tsconfig.base.json` or add `any`, `@ts-ignore` or eslint-disable comments to make a check pass.
2. Package versions are exact (`save-exact`), and `pnpm-lock.yaml` is committed. CI installs with `--frozen-lockfile`.
3. A new runtime dependency must be permissive (ADR 0005); the `licences` check fails on a licence that is not in `allowed-licenses.json`. Prefer what the kit already provides.
4. The README of the package is its API reference for an agent: every export has a bullet under its entry point's heading, and `tests/readme-coverage.test.ts` fails otherwise. Its section "How it appears in an application" is also in the repository's README.md (the package README is what npm shows): change both together.
5. A change to the package has an entry under `Unreleased` in `packages/invoicing/CHANGELOG.md`.
6. Every record has its own address (hub ADR-0010-R1): `/invoices` and `/invoices/:id` are one component with `useSelectedRecord`, and so are `/credit-notes` and `/credit-notes/:id`.
7. Sign off every commit (`git commit -s`); the DCO check rejects unsigned commits.
8. Never commit secrets, credentials, tokens or personal data. Sample data uses invented names and the domains `example.com`, `*.example` and `*.test`.
9. This repository is public: no customer, employer, internal project or private repository is named, and no path of a machine.
10. Before you build a new feature, check the hub's [list of planned commercial add-ons](https://github.com/eolent/eolent/blob/main/docs/free-and-commercial.md#planned-commercial-add-ons). A feature on it is not added to the open-source repositories; tell the person you work for instead (hub [ADR 0028](https://github.com/eolent/eolent/blob/main/docs/adr/0028-commercial-features-and-contributions.md)). If you cannot read the list, ask that person before you build the feature.

## Standards

ReviewBot holds pull requests here to the rules the hub generates from its ADRs; see the comments of [`.reviewbot.yaml`](.reviewbot.yaml).
