/**
 * Stale mint scanner smoke — offline CLI/options; live RPC verify only when STALE_MINT_SMOKE_LIVE=true
 * Run: npm run smoke:stale-mints
 */

import assert from 'node:assert';
import { parseCliArgs } from '../../src/services/staleMintScanner/cliOptions.js';
import { filterMetadataCandidates, mapRawCollection } from '../../src/services/staleMintScanner/index.js';

const LIVE = process.env.STALE_MINT_SMOKE_LIVE === 'true';
console.log(`[smoke:stale-mints] STALE_MINT_SMOKE_LIVE=${LIVE}`);

const opts = parseCliArgs(['--dry-run', '--seed-limit', '5', '--min-stale-days', '30']);
assert(opts);
assert.strictEqual(opts.dryRun, true);
assert.strictEqual(opts.seedLimit, 5);

const candidate = mapRawCollection({
    id: '0x1234567890123456789012345678901234567890',
    name: 'Smoke Test Collection',
    slug: 'smoke-test',
    tokenCount: '100',
    lastMintTimestamp: Math.floor(Date.now() / 1000) - 60 * 86400,
    mintStages: [{ price: { amount: { native: 0 } }, maxSupply: 1000 }],
    volume: { '7day': 1.2, allTime: 10 },
});
assert.strictEqual(candidate.hasFreeMintStage, true);

const filtered = filterMetadataCandidates([candidate], opts);
assert.strictEqual(filtered.length, 1);

if (LIVE) {
    const { JsonRpcProvider } = await import('ethers');
    const { verifyMintCandidate } = await import('../../src/services/staleMintScanner/onChainVerify.js');
    const url = (process.env.PROVIDER_URL || 'https://ethereum.publicnode.com').split(',')[0].trim();
    const provider = new JsonRpcProvider(url, 1, { staticNetwork: true });
    const result = await verifyMintCandidate(
        { ...candidate, contract: '0x75e43a3eee0c70cb04327dac42771156b4893b6d', name: 'live-probe' },
        provider,
        { ...opts, skipSimulation: true, freeOnly: false, dryRun: false }
    );
    console.log(`  live verify result: ${result ? result.contract : 'null (expected for sold-out/paid)'}`);
} else {
    console.log('  offline stale mint scanner options OK');
}

console.log('\n smoke:stale-mints passed\n');
