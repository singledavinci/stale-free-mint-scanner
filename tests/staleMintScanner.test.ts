/**
 * staleMintScanner unit tests (offline)
 */
import assert from 'node:assert';
import {
    filterMetadataCandidates,
    getVolumeForWindow,
    mapRawCollection,
    passesMetadataFilters,
    rankHits,
    hitsToCsv,
    csvPathForJson,
} from '../src/services/staleMintScanner/index.js';
import type { ReservoirCandidate, ScanOptions, VerifiedMintHit } from '../src/services/staleMintScanner/types.js';

const baseOptions: ScanOptions = {
    minStaleDays: 30,
    freeOnly: true,
    minRemaining: 1,
    maxRemaining: 0,
    minVolumeEth: 0,
    maxVolumeEth: 0,
    volumeWindow: '7d',
    minMaxSupply: 0,
    maxMaxSupply: 0,
    minFloorEth: 0,
    maxFloorEth: 0,
    seedLimit: 200,
    verifyLimit: 100,
    sortBy: 'staleDays',
    output: 'reports/stale-free-mints.json',
    checkpointPath: 'data/stale-mint-scan-progress.json',
    resume: false,
    dryRun: false,
    skipSimulation: false,
    contracts: [],
    reservoirDelayMs: 300,
    rpcSeedBlocks: 30000,
    rpcSeed: false,
};

function makeCandidate(overrides: Partial<ReservoirCandidate> = {}): ReservoirCandidate {
    return {
        contract: '0xabc1234567890123456789012345678901234567',
        name: 'Test Collection',
        slug: 'test-collection',
        tokenCount: 500,
        maxSupply: 1000,
        lastMintTimestamp: Math.floor(Date.now() / 1000) - 60 * 86400,
        lastMintDaysAgo: 60,
        volume1dEth: 0.1,
        volume7dEth: 2.5,
        volume30dEth: 8,
        volumeAllTimeEth: 50,
        salesCount7d: 5,
        floorEth: 0.002,
        hasFreeMintStage: true,
        mintStagePriceEth: 0,
        ...overrides,
    };
}

console.log('Test: mapRawCollection extracts contract and free stage...');
{
    const mapped = mapRawCollection({
        id: '0xabc1234567890123456789012345678901234567',
        name: 'Raw Collection',
        slug: 'raw-col',
        tokenCount: '842',
        lastMintTimestamp: 1700000000,
        mintStages: [{ price: { amount: { native: 0 } }, maxSupply: 1000 }],
        volume: { '7day': 1.5, allTime: 20 },
        salesCount: { '7day': 2 },
        floorAsk: { price: { amount: { native: 0.001 } } },
    });
    assert.strictEqual(mapped.contract, '0xabc1234567890123456789012345678901234567');
    assert.strictEqual(mapped.tokenCount, 842);
    assert.strictEqual(mapped.hasFreeMintStage, true);
    assert.strictEqual(mapped.volume7dEth, 1.5);
    console.log('  OK');
}

console.log('Test: passesMetadataFilters rejects fresh mints...');
{
    const fresh = makeCandidate({ lastMintDaysAgo: 5 });
    assert.strictEqual(passesMetadataFilters(fresh, baseOptions), false);
    const stale = makeCandidate({ lastMintDaysAgo: 45 });
    assert.strictEqual(passesMetadataFilters(stale, baseOptions), true);
    console.log('  OK');
}

console.log('Test: passesMetadataFilters rejects paid-only stages...');
{
    const paid = makeCandidate({ hasFreeMintStage: false, mintStagePriceEth: 0.05 });
    assert.strictEqual(passesMetadataFilters(paid, baseOptions), false);
    console.log('  OK');
}

console.log('Test: volume window filter...');
{
    const lowVol = makeCandidate({ volume7dEth: 0.5 });
    const opts = { ...baseOptions, minVolumeEth: 1 };
    assert.strictEqual(passesMetadataFilters(lowVol, opts), false);
    assert.strictEqual(getVolumeForWindow(lowVol, '7d'), 0.5);
    assert.strictEqual(getVolumeForWindow(lowVol, 'all'), 50);
    console.log('  OK');
}

console.log('Test: remaining supply filter...');
{
    const soldOut = makeCandidate({ tokenCount: 1000, maxSupply: 1000 });
    assert.strictEqual(passesMetadataFilters(soldOut, baseOptions), false);
    const opts = { ...baseOptions, minRemaining: 100 };
    const fewLeft = makeCandidate({ tokenCount: 950, maxSupply: 1000 });
    assert.strictEqual(passesMetadataFilters(fewLeft, opts), false);
    console.log('  OK');
}

console.log('Test: rankHits by remaining and volume...');
{
    const hit = (remaining: number, vol: number, stale: number): VerifiedMintHit => ({
        contract: '0x1',
        name: 'A',
        slug: 'a',
        mintType: 'direct',
        mintPriceEth: '0',
        totalSupply: 100,
        maxSupply: 100 + remaining,
        remaining,
        percentMinted: 50,
        lastMintDaysAgo: stale,
        volume7dEth: vol,
        volumeAllTimeEth: vol * 10,
        salesCount7d: 1,
        floorEth: 0.001,
        mintStillSimulates: true,
        seaDropActive: false,
        openseaUrl: 'https://opensea.io/collection/a',
        etherscanUrl: 'https://etherscan.io/address/0x1',
        verifiedAt: new Date().toISOString(),
    });

    const byRemaining = rankHits([hit(10, 5, 30), hit(200, 1, 90)], 'remaining');
    assert.strictEqual(byRemaining[0].remaining, 200);

    const byVol = rankHits([hit(10, 5, 30), hit(200, 1, 90)], 'volume7d');
    assert.strictEqual(byVol[0].volume7dEth, 5);
    console.log('  OK');
}

console.log('Test: hitsToCsv and csvPathForJson...');
{
    const csv = hitsToCsv([makeCandidate() as unknown as VerifiedMintHit].map(c => ({
        contract: c.contract,
        name: c.name,
        slug: c.slug,
        mintType: 'direct' as const,
        mintPriceEth: '0',
        totalSupply: 500,
        maxSupply: 1000,
        remaining: 500,
        percentMinted: 50,
        lastMintDaysAgo: 60,
        volume7dEth: 2.5,
        volumeAllTimeEth: 50,
        salesCount7d: 5,
        floorEth: 0.002,
        mintStillSimulates: true,
        seaDropActive: false,
        openseaUrl: 'https://opensea.io/collection/test',
        etherscanUrl: 'https://etherscan.io/address/0xabc',
        verifiedAt: '2026-01-01T00:00:00.000Z',
    })));
    assert.ok(csv.includes('contract,name,slug'));
    assert.ok(csv.includes('test-collection'));
    assert.strictEqual(csvPathForJson('reports/out.json'), 'reports/out.csv');
    console.log('  OK');
}

console.log('Test: filterMetadataCandidates batch...');
{
    const list = filterMetadataCandidates(
        [
            makeCandidate({ lastMintDaysAgo: 5 }),
            makeCandidate({ lastMintDaysAgo: 60 }),
            makeCandidate({ hasFreeMintStage: false, mintStagePriceEth: 1 }),
        ],
        baseOptions
    );
    assert.strictEqual(list.length, 1);
    console.log('  OK');
}

console.log('All staleMintScanner tests passed.');
