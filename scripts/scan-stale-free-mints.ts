import * as dotenv from 'dotenv';
import { JsonRpcProvider } from 'ethers';
import {
    candidatesFromContracts,
    createEmptyCheckpoint,
    enrichCandidateFromReservoir,
    fetchReservoirCandidates,
    fetchOpenSeaCandidates,
    fetchRpcMintCandidates,
    filterMetadataCandidates,
    hitsToCsv,
    csvPathForJson,
    loadCheckpoint,
    parseCliArgs,
    printSummaryTable,
    rankHits,
    saveCheckpoint,
    verifyMintCandidate,
    writeCsv,
    writeReport,
} from '../src/services/staleMintScanner/index.js';
import type { ReservoirCandidate, ScanCheckpoint, ScanReport } from '../src/services/staleMintScanner/types.js';

dotenv.config();

function resolveProviderUrl(): string {
    const url = (process.env.PROVIDER_URL || '').split(',')[0]?.trim();
    if (url) return url;
    return 'https://ethereum.publicnode.com';
}

async function runScan(): Promise<void> {
    const options = parseCliArgs(process.argv.slice(2));
    if (!options) return;

    console.log('Stale Free Mint Scanner');
    console.log('─'.repeat(40));

    let checkpoint: ScanCheckpoint;
    if (options.resume) {
        const loaded = loadCheckpoint(options.checkpointPath);
        checkpoint = loaded ?? createEmptyCheckpoint(options);
        if (loaded) {
            console.log(`Resuming checkpoint (${loaded.verifiedContracts.length} verified, ${loaded.hits.length} hits)`);
        }
    } else {
        checkpoint = createEmptyCheckpoint(options);
    }

    let metadataCandidates: ReservoirCandidate[] = [];

    if (options.contracts.length > 0) {
        metadataCandidates = candidatesFromContracts(options.contracts);
        console.log(`Using ${metadataCandidates.length} contract(s) from --contracts`);
    } else if (checkpoint.metadataCandidates.length > 0 && options.resume) {
        metadataCandidates = checkpoint.metadataCandidates;
        console.log(`Loaded ${metadataCandidates.length} seeded candidates from checkpoint`);
    } else if (options.rpcSeed) {
        const seedProvider = new JsonRpcProvider(resolveProviderUrl(), 1, { staticNetwork: true });
        metadataCandidates = await fetchRpcMintCandidates(seedProvider, options.seedLimit, options.rpcSeedBlocks);
        checkpoint.seededCount = metadataCandidates.length;
    } else {
        console.log(`Fetching up to ${options.seedLimit} candidates...`);
        try {
            const seed = await fetchReservoirCandidates(
                options,
                options.resume ? checkpoint.reservoirContinuation : null
            );
            metadataCandidates = seed.candidates;
            checkpoint.reservoirContinuation = seed.continuation;
            checkpoint.seededCount = metadataCandidates.length;
            console.log(`Reservoir returned ${seed.rawCount} raw → ${metadataCandidates.length} ETH contracts`);
        } catch (reservoirErr) {
            console.warn(`Reservoir unavailable (${reservoirErr instanceof Error ? reservoirErr.message : reservoirErr})`);
            try {
                console.log('Trying OpenSea API...');
                const os = await fetchOpenSeaCandidates(options);
                metadataCandidates = os.candidates;
                checkpoint.seededCount = metadataCandidates.length;
            } catch (openSeaErr) {
                console.warn(`OpenSea unavailable (${openSeaErr instanceof Error ? openSeaErr.message : openSeaErr})`);
                console.log('Falling back to RPC mint-log seed...');
                const seedProvider = new JsonRpcProvider(resolveProviderUrl(), 1, { staticNetwork: true });
                metadataCandidates = await fetchRpcMintCandidates(
                    seedProvider,
                    options.seedLimit,
                    options.rpcSeedBlocks
                );
                checkpoint.seededCount = metadataCandidates.length;
            }
        }
    }

    const filtered = filterMetadataCandidates(metadataCandidates, options);
    checkpoint.metadataCandidates = metadataCandidates;
    console.log(`Metadata filter: ${filtered.length} candidates pass pre-filters`);

    if (options.dryRun) {
        const report: ScanReport = {
            scannedAt: new Date().toISOString(),
            options,
            seedCount: metadataCandidates.length,
            verifiedCount: 0,
            hitCount: filtered.length,
            hits: filtered.map(c => ({
                contract: c.contract,
                name: c.name,
                slug: c.slug,
                mintType: 'direct' as const,
                mintPriceEth: c.mintStagePriceEth !== null ? String(c.mintStagePriceEth) : '0',
                totalSupply: c.tokenCount,
                maxSupply: c.maxSupply ?? 0,
                remaining: c.maxSupply !== null ? Math.max(0, c.maxSupply - c.tokenCount) : 0,
                percentMinted:
                    c.maxSupply && c.maxSupply > 0
                        ? Math.round((c.tokenCount / c.maxSupply) * 1000) / 10
                        : 0,
                lastMintDaysAgo: c.lastMintDaysAgo,
                volume7dEth: c.volume7dEth,
                volumeAllTimeEth: c.volumeAllTimeEth,
                salesCount7d: c.salesCount7d,
                floorEth: c.floorEth,
                mintStillSimulates: false,
                seaDropActive: false,
                openseaUrl: c.slug
                    ? `https://opensea.io/collection/${c.slug}`
                    : `https://opensea.io/assets/ethereum/${c.contract}`,
                etherscanUrl: `https://etherscan.io/address/${c.contract}`,
                verifiedAt: new Date().toISOString(),
            })),
        };

        const ranked = rankHits(report.hits, options.sortBy);
        report.hits = ranked;
        writeReport(options.output, report);
        writeCsv(csvPathForJson(options.output), hitsToCsv(ranked));
        printSummaryTable(ranked);
        console.log(`Dry-run report written to ${options.output}`);
        return;
    }

    const provider = new JsonRpcProvider(resolveProviderUrl(), 1, { staticNetwork: true });
    const verifiedSet = new Set(checkpoint.verifiedContracts);
    const hits = [...checkpoint.hits];
    let verifiedThisRun = 0;

    for (const candidate of filtered) {
        if (verifiedSet.has(candidate.contract)) continue;
        if (verifiedThisRun >= options.verifyLimit) {
            console.log(`Reached verify limit (${options.verifyLimit}), stopping. Use --resume to continue.`);
            break;
        }

        process.stdout.write(`Verifying ${candidate.contract.slice(0, 10)}… `);
        let enriched = candidate;
        if (options.contracts.length > 0) {
            enriched = await enrichCandidateFromReservoir(candidate);
        }

        try {
            const hit = await verifyMintCandidate(enriched, provider, options);
            verifiedSet.add(candidate.contract);
            verifiedThisRun++;
            checkpoint.verifiedContracts = [...verifiedSet];

            if (hit) {
                hits.push(hit);
                checkpoint.hits = hits;
                console.log(`HIT (${hit.mintType}, ${hit.remaining} left)`);
            } else {
                console.log('skip');
            }
        } catch (err) {
            verifiedSet.add(candidate.contract);
            verifiedThisRun++;
            const msg = err instanceof Error ? err.message.slice(0, 80) : String(err);
            console.log(`error: ${msg}`);
        }

        saveCheckpoint(options.checkpointPath, checkpoint);
    }

    checkpoint.completed = verifiedThisRun < options.verifyLimit;
    saveCheckpoint(options.checkpointPath, checkpoint);

    const ranked = rankHits(hits, options.sortBy);
    const report: ScanReport = {
        scannedAt: new Date().toISOString(),
        options,
        seedCount: metadataCandidates.length,
        verifiedCount: verifiedSet.size,
        hitCount: ranked.length,
        hits: ranked,
    };

    writeReport(options.output, report);
    writeCsv(csvPathForJson(options.output), hitsToCsv(ranked));
    printSummaryTable(ranked);
    console.log(`Report: ${options.output}`);
    console.log(`CSV:    ${csvPathForJson(options.output)}`);
    console.log(`Verified ${verifiedThisRun} this run, ${ranked.length} total hits`);
}

runScan().catch(err => {
    console.error('Scan failed:', err instanceof Error ? err.message : err);
    process.exit(1);
});
