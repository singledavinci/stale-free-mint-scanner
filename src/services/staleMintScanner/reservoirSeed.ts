import { reservoirRequestHeaders } from '../../config/reservoir.js';
import type { ReservoirCollectionRaw, ReservoirCandidate, ScanOptions } from './types.js';
import { normalizeReservoirCollection } from './metadataFilters.js';

const RESERVOIR_BASE = 'https://api.reservoir.tools/collections/v7';

export interface ReservoirFetchResult {
    candidates: ReservoirCandidate[];
    continuation: string | null;
    rawCount: number;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function parseNumber(value: unknown): number {
    if (value === null || value === undefined) return 0;
    const n = typeof value === 'number' ? value : parseFloat(String(value));
    return Number.isFinite(n) ? n : 0;
}

export function mapRawCollection(raw: ReservoirCollectionRaw): ReservoirCandidate {
    const nowSec = Math.floor(Date.now() / 1000);
    const lastMintTs = raw.lastMintTimestamp ?? null;
    const lastMintDaysAgo =
        lastMintTs && lastMintTs > 0
            ? Math.floor((nowSec - lastMintTs) / 86400)
            : null;

    const volume = raw.volume ?? {};
    const salesCount = raw.salesCount ?? {};

    let maxSupply: number | null = null;
    let hasFreeMintStage = false;
    let mintStagePriceEth: number | null = null;

    for (const stage of raw.mintStages ?? []) {
        const stageMax = stage.maxSupply;
        if (stageMax !== undefined && stageMax > 0) {
            maxSupply = maxSupply === null ? stageMax : Math.max(maxSupply, stageMax);
        }
        const native = stage.price?.amount?.native;
        const decimal = stage.price?.amount?.decimal;
        const priceEth =
            native !== undefined
                ? native
                : decimal !== undefined
                  ? decimal
                  : stage.price?.amount?.raw
                    ? parseNumber(stage.price.amount.raw) / 1e18
                    : null;
        if (priceEth !== null) {
            if (mintStagePriceEth === null || priceEth < mintStagePriceEth) {
                mintStagePriceEth = priceEth;
            }
            if (priceEth === 0) {
                hasFreeMintStage = true;
            }
        }
    }

    if (!hasFreeMintStage && mintStagePriceEth === 0) {
        hasFreeMintStage = true;
    }

    const tokenCount = parseNumber(raw.tokenCount);
    const contract =
        raw.primaryContract?.toLowerCase() ??
        (raw.id.startsWith('0x') && raw.id.length === 42 ? raw.id.toLowerCase() : raw.id.split(':')[0]?.toLowerCase() ?? '');

    return {
        contract,
        name: raw.name ?? contract,
        slug: raw.slug ?? '',
        tokenCount,
        maxSupply,
        lastMintTimestamp: lastMintTs,
        lastMintDaysAgo,
        volume1dEth: parseNumber(volume['1day']),
        volume7dEth: parseNumber(volume['7day']),
        volume30dEth: parseNumber(volume['30day']),
        volumeAllTimeEth: parseNumber(volume.allTime),
        salesCount7d: parseNumber(salesCount['7day']),
        floorEth: raw.floorAsk?.price?.amount?.native ?? null,
        hasFreeMintStage,
        mintStagePriceEth,
    };
}

async function fetchReservoirPage(params: URLSearchParams): Promise<{
    collections: ReservoirCollectionRaw[];
    continuation: string | null;
}> {
    const headers: Record<string, string> = {
        Accept: 'application/json',
        ...reservoirRequestHeaders(),
    };

    const url = `${RESERVOIR_BASE}?${params.toString()}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Reservoir API ${res.status}: ${body.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
        collections?: ReservoirCollectionRaw[];
        continuation?: string;
    };

    return {
        collections: data.collections ?? [],
        continuation: data.continuation ?? null,
    };
}

export async function fetchReservoirCandidates(
    options: ScanOptions,
    startContinuation: string | null = null
): Promise<ReservoirFetchResult> {
    const candidates: ReservoirCandidate[] = [];
    let continuation: string | null = startContinuation;
    let rawCount = 0;

    while (candidates.length < options.seedLimit) {
        const limit = Math.min(1000, options.seedLimit - candidates.length);
        const params = new URLSearchParams({
            includeMintStages: 'true',
            includeSalesCount: 'true',
            excludeSpam: 'true',
            excludeNsfw: 'true',
            sortBy: 'lastMintTimestamp',
            sortDirection: 'asc',
            limit: String(Math.max(limit, 20)),
        });

        if (continuation) {
            params.set('continuation', continuation);
        }

        const page = await fetchReservoirPage(params);
        rawCount += page.collections.length;

        for (const raw of page.collections) {
            const candidate = mapRawCollection(raw);
            const normalized = normalizeReservoirCollection(candidate);
            if (normalized && passesReservoirChainFilter(raw)) {
                candidates.push(normalized);
            }
            if (candidates.length >= options.seedLimit) break;
        }

        continuation = page.continuation;
        if (!continuation || page.collections.length === 0) break;

        await sleep(options.reservoirDelayMs);
    }

    return { candidates, continuation, rawCount };
}

function passesReservoirChainFilter(raw: ReservoirCollectionRaw): boolean {
    if (raw.chainId !== undefined && raw.chainId !== 1) return false;
    const id = raw.id.toLowerCase();
    if (!id.startsWith('0x')) return false;
    const contract = raw.primaryContract?.toLowerCase() ?? id.split(':')[0];
    return /^0x[a-f0-9]{40}$/.test(contract);
}

export function candidatesFromContracts(contracts: string[]): ReservoirCandidate[] {
    return contracts.map(addr => {
        const contract = addr.toLowerCase();
        return {
            contract,
            name: contract,
            slug: '',
            tokenCount: 0,
            maxSupply: null,
            lastMintTimestamp: null,
            lastMintDaysAgo: null,
            volume1dEth: 0,
            volume7dEth: 0,
            volume30dEth: 0,
            volumeAllTimeEth: 0,
            salesCount7d: 0,
            floorEth: null,
            hasFreeMintStage: false,
            mintStagePriceEth: null,
        };
    });
}
