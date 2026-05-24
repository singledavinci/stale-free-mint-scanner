# Stale Free Mint Scanner

Find **old Ethereum NFT collections with remaining free mint supply**, filterable by secondary-market volume and collection size.

Discovery + reporting only — not auto-minting.

## How it works

1. **Seed** — pull candidates from [Reservoir](https://reservoir.tools/) (`/collections/v7`, sorted by oldest `lastMintTimestamp`)
2. **Pre-filter** — free mint hints, volume band, supply remaining, stale age
3. **Verify on-chain** — SeaDrop + direct contract probes + optional `estimateGas` simulation
4. **Output** — ranked JSON + CSV with OpenSea/Etherscan links

## Setup

```bash
git clone https://github.com/singledavinci/stale-free-mint-scanner.git
cd stale-free-mint-scanner
npm install
cp .env.example .env
# Edit .env — set PROVIDER_URL (required for on-chain verification)
```

Optional: `RESERVOIR_API_KEY` from [reservoir.tools](https://reservoir.tools/) for higher API rate limits.

## Quick start

```bash
# Default scan
npm run scan

# Low-volume stale mints (90+ days old, under 5 ETH volume)
npm run scan -- --min-stale-days 90 --max-volume-eth 5 --seed-limit 200

# High-volume collections with supply left
npm run scan -- --min-volume-eth 50 --sort-by volume7d

# Dry run — metadata filters only, no RPC
npm run scan -- --dry-run --seed-limit 50

# Re-check specific contracts
npm run scan -- --contracts 0xYourContract --skip-simulation
```

## Output

- JSON: `reports/stale-free-mints.json` (or `--output` path)
- CSV: same path with `.csv` extension
- Checkpoint: `data/stale-mint-scan-progress.json` (use `--resume` to continue)

## Filter reference

| Flag | Default | Description |
|------|---------|-------------|
| `--min-stale-days` | 30 | Last mint must be at least N days ago |
| `--free-only` | true | Require mint price 0 |
| `--min-remaining` | 1 | Min tokens left to mint |
| `--max-volume-eth` | 0 | Max secondary volume (0 = no cap) |
| `--volume-window` | 7d | `1d`, `7d`, `30d`, or `all` |
| `--seed-limit` | 200 | Max Reservoir candidates |
| `--verify-limit` | 100 | Max on-chain checks per run |
| `--sort-by` | staleDays | `remaining`, `volume7d`, `volumeAll`, `floor` |
| `--dry-run` | false | Skip on-chain verification |
| `--resume` | false | Continue from checkpoint |

Run `npm run scan -- --help` for all options.

## Tests

```bash
npm test
npm run test:smoke
npm run typecheck
```

## License

MIT
