import { openSeaRequestHeaders } from '../config/opensea.js';
import type { ReservoirCandidate, ScanOptions } from './staleMintScanner/types.js';

const OPENSEA_BASE = 'https://api.opensea.io/api/v2/collections';

interface OpenSeaContract {
    address?: string;
    chain?: string;
}

interface OpenSeaCollection {
    collection?: string;
    name?: string;
    contracts?: OpenSeaContract[];
    total_supply?: number;
    unique_item_count?: number;
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchOpenSeaPage(params: URLSearchParams): Promise<{
    collections: OpenSeaCollection[];
    next: string | null;
}> {
    const url = `${OPENSEA_BASE}?${params.toString()}`;
    let lastErr: Error | null = null;

    for (let attempt = 0; attempt < 5; attempt++) {
        const res = await fetch(url, { headers: openSeaRequestHeaders() });
        if (res.status === 429) {
            const wait = 2000 * Math.pow(2, attempt);
            console.warn(`OpenSea rate limit — waiting ${wait}ms...`);
            await sleep(wait);
            continue;
        }
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            throw new Error(`OpenSea API ${res.status}: ${body.slice(0, 200)}`);
        }
        const data = (await res.json()) as { collections?: OpenSeaCollection[]; next?: string };
        return { collections: data.collections ?? [], next: data.next ?? null };
    }
    throw lastErr ?? new Error('OpenSea API rate limit exceeded after retries');
}

function mapOpenSeaCollection(raw: OpenSeaCollection): ReservoirCandidate | null {
    const ethContract = (raw.contracts ?? []).find(
        c => (c.chain ?? 'ethereum').toLowerCase() === 'ethereum' && c.address
    );
    if (!ethContract?.address) return null;
    const contract = ethContract.address.toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(contract)) return null;

    const tokenCount = raw.unique_item_count ?? raw.total_supply ?? 0;

    return {
        contract,
        name: raw.name ?? contract,
        slug: raw.collection ?? '',
        tokenCount: typeof tokenCount === 'number' ? tokenCount : 0,
        maxSupply: null,
        lastMintTimestamp: null,
        lastMintDaysAgo: null,
        volume1dEth: 0,
        volume7dEth: 0,
        volume30dEth: 0,
        volumeAllTimeEth: 0,
        salesCount7d: 0,
        floorEth: null,
        hasFreeMintStage: true,
        mintStagePriceEth: null,
    };
}

export async function fetchOpenSeaCandidates(options: ScanOptions): Promise<{
    candidates: ReservoirCandidate[];
    rawCount: number;
}> {
    const candidates: ReservoirCandidate[] = [];
    let next: string | null = null;
    let rawCount = 0;
    let page = 0;

    while (candidates.length < options.seedLimit) {
        const params = new URLSearchParams({
            chain: 'ethereum',
            limit: String(Math.min(200, options.seedLimit - candidates.length)),
        });
        if (next) params.set('next', next);

        const result = await fetchOpenSeaPage(params);
        rawCount += result.collections.length;
        page++;

        for (const raw of result.collections) {
            const mapped = mapOpenSeaCollection(raw);
            if (mapped) candidates.push(mapped);
            if (candidates.length >= options.seedLimit) break;
        }

        next = result.next;
        if (!next || result.collections.length === 0) break;
        await sleep(Math.max(options.reservoirDelayMs, 400));
    }

    console.log(`OpenSea returned ${rawCount} raw → ${candidates.length} ETH contracts (${page} page(s))`);
    return { candidates, rawCount };
}
