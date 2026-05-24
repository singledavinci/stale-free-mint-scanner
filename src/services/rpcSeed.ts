import type { JsonRpcProvider } from 'ethers';
import { rpcRetry, withSerializedRpc } from './rpcLimiter.js';
import type { ReservoirCandidate } from './staleMintScanner/types.js';

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO_ADDRESS_TOPIC =
    '0x0000000000000000000000000000000000000000000000000000000000000000';

/**
 * Fallback when Reservoir API is unreachable: collect NFT contracts from recent mint logs.
 */
export async function fetchRpcMintCandidates(
    provider: JsonRpcProvider,
    limit: number,
    lookbackBlocks: number
): Promise<ReservoirCandidate[]> {
    const block = await withSerializedRpc(() =>
        rpcRetry(() => provider.getBlockNumber(), 'rpcSeed/block')
    );

    const fromBlock = Math.max(0, block - lookbackBlocks);
    const chunkSize = 4_000;
    const contracts = new Set<string>();

    console.log(`RPC seed: scanning mint logs ${fromBlock} → ${block} (${lookbackBlocks} blocks)...`);

    for (let start = fromBlock; start <= block && contracts.size < limit * 3; start += chunkSize) {
        const end = Math.min(start + chunkSize - 1, block);
        try {
            const logs = await withSerializedRpc(() =>
                rpcRetry(
                    () =>
                        provider.getLogs({
                            fromBlock: start,
                            toBlock: end,
                            topics: [TRANSFER_TOPIC, ZERO_ADDRESS_TOPIC],
                        }),
                    `rpcSeed/logs/${start}`
                )
            );
            for (const log of logs) {
                if (log.address && /^0x[a-f0-9]{40}$/.test(log.address)) {
                    contracts.add(log.address.toLowerCase());
                }
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message.slice(0, 60) : String(err);
            console.warn(`  chunk ${start}-${end} skipped: ${msg}`);
        }
    }

    const list = [...contracts].slice(0, limit);
    console.log(`RPC seed: found ${contracts.size} unique contracts, using ${list.length}`);

    return list.map(contract => ({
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
        hasFreeMintStage: true,
        mintStagePriceEth: null,
    }));
}
