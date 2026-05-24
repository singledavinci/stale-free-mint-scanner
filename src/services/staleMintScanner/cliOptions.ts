import type { ScanOptions, SortBy, VolumeWindow } from './types.js';

function parseNumber(value: string | undefined, fallback: number): number {
    if (value === undefined) return fallback;
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : fallback;
}

function parseIntArg(value: string | undefined, fallback: number): number {
    if (value === undefined) return fallback;
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : fallback;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
    if (value === undefined) return fallback;
    const v = value.toLowerCase();
    if (v === 'true' || v === '1' || v === 'yes') return true;
    if (v === 'false' || v === '0' || v === 'no') return false;
    return fallback;
}

function nextArgValue(argv: string[], index: number): { value: string | undefined; next: number } {
    const token = argv[index];
    if (token.includes('=')) {
        return { value: token.split('=').slice(1).join('='), next: index + 1 };
    }
    return { value: argv[index + 1], next: index + 2 };
}

export function printHelp(): void {
    console.log(`
Stale Free Mint Scanner — find old Ethereum NFT collections with remaining free mint supply.

Usage:
  npx tsx scripts/scan-stale-free-mints.ts [options]

Options:
  --min-stale-days N       Last mint must be at least N days ago (default: 30)
  --free-only              Require mint price 0 (default: true)
  --no-free-only           Allow paid mints
  --min-remaining N        Min tokens left to mint (default: 1)
  --max-remaining N        Max tokens left (0 = no cap)
  --min-volume-eth N       Min secondary volume in ETH (default: 0)
  --max-volume-eth N       Max secondary volume (0 = no cap)
  --volume-window W        1d | 7d | 30d | all (default: 7d)
  --min-max-supply N       Min collection size (default: 0)
  --max-max-supply N       Max collection size (0 = no cap)
  --min-floor-eth N        Min floor price (default: 0)
  --max-floor-eth N        Max floor price (0 = no cap)
  --seed-limit N           Max Reservoir candidates (default: 200)
  --verify-limit N         Max on-chain verifications (default: 100)
  --sort-by KEY            remaining | volume7d | volumeAll | staleDays | floor
  --output PATH            JSON output path (default: reports/stale-free-mints.json)
  --checkpoint PATH        Checkpoint file (default: data/stale-mint-scan-progress.json)
  --resume                 Continue from checkpoint
  --dry-run                Seed + metadata filters only, skip RPC verification
  --skip-simulation        Skip estimateGas simulation gate
  --contracts LIST         Comma-separated contract addresses (skip Reservoir seed)
  --reservoir-delay-ms N   Delay between Reservoir pages (default: 300)
  --help                   Show this help

Environment:
  PROVIDER_URL             Ethereum RPC (required unless --dry-run with --contracts)
  RESERVOIR_API_KEY        Optional but recommended for Reservoir API

Examples:
  npx tsx scripts/scan-stale-free-mints.ts --min-stale-days 90 --max-volume-eth 5
  npx tsx scripts/scan-stale-free-mints.ts --min-volume-eth 50 --sort-by volume7d
  npx tsx scripts/scan-stale-free-mints.ts --contracts 0xabc...,0xdef... --dry-run
`);
}

export function parseCliArgs(argv: string[]): ScanOptions | null {
    if (argv.includes('--help') || argv.includes('-h')) {
        printHelp();
        return null;
    }

    let minStaleDays = 30;
    let freeOnly = true;
    let minRemaining = 1;
    let maxRemaining = 0;
    let minVolumeEth = 0;
    let maxVolumeEth = 0;
    let volumeWindow: VolumeWindow = '7d';
    let minMaxSupply = 0;
    let maxMaxSupply = 0;
    let minFloorEth = 0;
    let maxFloorEth = 0;
    let seedLimit = 200;
    let verifyLimit = 100;
    let sortBy: SortBy = 'staleDays';
    let output = 'reports/stale-free-mints.json';
    let checkpointPath = 'data/stale-mint-scan-progress.json';
    let resume = false;
    let dryRun = false;
    let skipSimulation = false;
    let contracts: string[] = [];
    let reservoirDelayMs = 300;
    let rpcSeedBlocks = 30000;
    let rpcSeed = false;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const { value, next } = nextArgValue(argv, i);

        switch (arg) {
            case '--min-stale-days':
                minStaleDays = parseIntArg(value, minStaleDays);
                i = next - 1;
                break;
            case '--free-only':
                freeOnly = true;
                break;
            case '--no-free-only':
                freeOnly = false;
                break;
            case '--min-remaining':
                minRemaining = parseIntArg(value, minRemaining);
                i = next - 1;
                break;
            case '--max-remaining':
                maxRemaining = parseIntArg(value, maxRemaining);
                i = next - 1;
                break;
            case '--min-volume-eth':
                minVolumeEth = parseNumber(value, minVolumeEth);
                i = next - 1;
                break;
            case '--max-volume-eth':
                maxVolumeEth = parseNumber(value, maxVolumeEth);
                i = next - 1;
                break;
            case '--volume-window':
                if (value === '1d' || value === '7d' || value === '30d' || value === 'all') {
                    volumeWindow = value;
                }
                i = next - 1;
                break;
            case '--min-max-supply':
                minMaxSupply = parseIntArg(value, minMaxSupply);
                i = next - 1;
                break;
            case '--max-max-supply':
                maxMaxSupply = parseIntArg(value, maxMaxSupply);
                i = next - 1;
                break;
            case '--min-floor-eth':
                minFloorEth = parseNumber(value, minFloorEth);
                i = next - 1;
                break;
            case '--max-floor-eth':
                maxFloorEth = parseNumber(value, maxFloorEth);
                i = next - 1;
                break;
            case '--seed-limit':
                seedLimit = parseIntArg(value, seedLimit);
                i = next - 1;
                break;
            case '--verify-limit':
                verifyLimit = parseIntArg(value, verifyLimit);
                i = next - 1;
                break;
            case '--sort-by':
                if (
                    value === 'remaining' ||
                    value === 'volume7d' ||
                    value === 'volumeAll' ||
                    value === 'staleDays' ||
                    value === 'floor'
                ) {
                    sortBy = value;
                }
                i = next - 1;
                break;
            case '--output':
                output = value ?? output;
                i = next - 1;
                break;
            case '--checkpoint':
                checkpointPath = value ?? checkpointPath;
                i = next - 1;
                break;
            case '--resume':
                resume = true;
                break;
            case '--dry-run':
                dryRun = true;
                break;
            case '--skip-simulation':
                skipSimulation = true;
                break;
            case '--contracts':
                contracts = (value ?? '')
                    .split(',')
                    .map(s => s.trim().toLowerCase())
                    .filter(Boolean);
                i = next - 1;
                break;
            case '--rpc-seed':
                rpcSeed = true;
                break;
            case '--rpc-seed-blocks':
                rpcSeedBlocks = parseIntArg(value, rpcSeedBlocks);
                i = next - 1;
                break;
            case '--reservoir-delay-ms':
                reservoirDelayMs = parseIntArg(value, reservoirDelayMs);
                i = next - 1;
                break;
            default:
                break;
        }
    }

    return {
        minStaleDays,
        freeOnly,
        minRemaining,
        maxRemaining,
        minVolumeEth,
        maxVolumeEth,
        volumeWindow,
        minMaxSupply,
        maxMaxSupply,
        minFloorEth,
        maxFloorEth,
        seedLimit,
        verifyLimit,
        sortBy,
        output,
        checkpointPath,
        resume,
        dryRun,
        skipSimulation,
        contracts,
        reservoirDelayMs,
        rpcSeedBlocks,
        rpcSeed,
    };
}
