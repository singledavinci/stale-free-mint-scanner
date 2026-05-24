import type { SortBy, VerifiedMintHit } from './types.js';

export function rankHits(hits: VerifiedMintHit[], sortBy: SortBy): VerifiedMintHit[] {
    const sorted = [...hits];
    sorted.sort((a, b) => compareHits(a, b, sortBy));
    return sorted;
}

function compareHits(a: VerifiedMintHit, b: VerifiedMintHit, sortBy: SortBy): number {
    switch (sortBy) {
        case 'remaining':
            return b.remaining - a.remaining;
        case 'volume7d':
            return b.volume7dEth - a.volume7dEth;
        case 'volumeAll':
            return b.volumeAllTimeEth - a.volumeAllTimeEth;
        case 'floor': {
            const af = a.floorEth ?? -1;
            const bf = b.floorEth ?? -1;
            return bf - af;
        }
        case 'staleDays':
        default: {
            const ad = a.lastMintDaysAgo ?? -1;
            const bd = b.lastMintDaysAgo ?? -1;
            return bd - ad;
        }
    }
}

export function hitsToCsv(hits: VerifiedMintHit[]): string {
    const headers = [
        'contract',
        'name',
        'slug',
        'mintType',
        'mintPriceEth',
        'totalSupply',
        'maxSupply',
        'remaining',
        'percentMinted',
        'lastMintDaysAgo',
        'volume7dEth',
        'volumeAllTimeEth',
        'salesCount7d',
        'floorEth',
        'mintStillSimulates',
        'seaDropActive',
        'openseaUrl',
        'etherscanUrl',
    ];

    const escape = (v: unknown): string => {
        const s = v === null || v === undefined ? '' : String(v);
        if (s.includes(',') || s.includes('"') || s.includes('\n')) {
            return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
    };

    const rows = hits.map(hit =>
        headers.map(h => escape((hit as unknown as Record<string, unknown>)[h])).join(',')
    );

    return [headers.join(','), ...rows].join('\n');
}

export function printSummaryTable(hits: VerifiedMintHit[], limit = 20): void {
    const top = hits.slice(0, limit);
    if (top.length === 0) {
        console.log('\nNo matching stale free mints found.\n');
        return;
    }

    console.log('\n── Top results ──');
    console.log(
        'Contract'.padEnd(44) +
            'Remain'.padStart(8) +
            'Floor'.padStart(10) +
            'Vol7d'.padStart(10) +
            'Stale'.padStart(8) +
            '  Name'
    );
    console.log('─'.repeat(100));

    for (const hit of top) {
        const floor = hit.floorEth !== null ? hit.floorEth.toFixed(4) : '—';
        const vol = hit.volume7dEth.toFixed(3);
        const stale = hit.lastMintDaysAgo !== null ? `${hit.lastMintDaysAgo}d` : '—';
        const name = hit.name.length > 28 ? hit.name.slice(0, 25) + '...' : hit.name;
        console.log(
            hit.contract.padEnd(44) +
                String(hit.remaining).padStart(8) +
                floor.padStart(10) +
                vol.padStart(10) +
                stale.padStart(8) +
                `  ${name}`
        );
    }
    console.log('');
}

export function csvPathForJson(jsonPath: string): string {
    return jsonPath.endsWith('.json') ? jsonPath.replace(/\.json$/, '.csv') : `${jsonPath}.csv`;
}
