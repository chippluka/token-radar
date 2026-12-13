# Token Launch Radar

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![entry rank](https://make.fun/badge/token-radar-01/chippluka/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![entry reward](https://make.fun/badge/token-radar-01/chippluka/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

A dashboard that ranks protocols which record no token yet by the implied value of a possible launch, using only the sealed DefiLlama snapshot supplied for the competition. Each ranked protocol also carries a concrete five-step farm plan.

This is an entry for make.fun's token launch radar competition. The implied value is this entry's model claim, not a prediction that a token will be issued.

## What it shows

- A board of 198 pre-token protocols ranked by implied value.
- The 40 protocols on the house watchlist, plus 158 found below the $50M floor.
- A detail view for every ranked protocol, with the value derivation and farm plan.
- Search, category and chain filters, a watchlist-only filter, and sortable columns.

## Model

```text
implied value = TVL x category multiple x growth factor x seasoning factor
```

- **Category multiple:** the median market-cap / TVL ratio of traded protocols in the same DefiLlama category. Categories with fewer than three traded comparables fall back to the all-protocol median.
- **Growth factor:** derived from the protocol's own 7-day TVL change, from 0.90 at -25% or worse to 1.20 at +50% or better.
- **Seasoning factor:** 3% per year tracked with no token recorded, capped at six years.

Wrapped, staked, bridged, versioned and exchange products are excluded, as are protocols whose token already trades.

## Run locally

Requires Node.js 22.18 or later. No dependencies are installed; the program uses only the Node standard library.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Adjust the `--input` path to where `snapshot.json` is. The program writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and `dossier.json` into the output directory. Open `out/dashboard/index.html` in a browser to view the dashboard; it renders with no network access.

In the grader, the snapshot is read from `/input/snapshot.json` and output is written to `/output`.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes the board, data, dashboard, screenshots and dossier.
- `lib/model.ts` — the ranking model and farm-plan generation.
- `dashboard/` — the static dashboard (`index.html`, `app.css`, `app.js`).
- `screenshots/` — board, detail and filtered views.
- `vendor/makefun-board.ts` — the vendored dossier library.
- `LICENSE` — MIT.

## Screenshots

![Board](screenshots/1-board.png)

![Detail](screenshots/2-detail.png)

![Filtered](screenshots/3-filtered.png)

## License

MIT. See `LICENSE`.
