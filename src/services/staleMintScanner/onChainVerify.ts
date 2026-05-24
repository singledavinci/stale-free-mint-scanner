import { AbiCoder, Contract, formatEther, JsonRpcProvider, ZeroAddress } from 'ethers';
import { findSeaDropPublicDrop, SEADROP_ROUTERS } from '../seaDropBuilder.js';
import { detectMintInfo, encodeDirectMintCalldata } from '../mintPriceDetector.js';
import { rpcRetry, withSerializedRpc } from '../rpcLimiter.js';
import type {
    MintType,
    ReservoirCandidate,
    ReservoirCollectionRaw,
    ScanOptions,
    VerifiedMintHit,
} from './types.js';

const SIM_FROM = '0x1111111111111111111111111111111111111111';
const ETH_ADDRESS = /^0x[a-f0-9]{40}$/;

const SEADROP_DETECT_ABI = [
    'function getMintStats(address nftContract, address minter) view returns (uint256 minterNumMinted, uint256 currentTotalSupply, uint256 maxSupply)',
];

async function pacedRpc<T>(label: string, fn: () => Promise<T>): Promise<T> {
    return withSerializedRpc(() => rpcRetry(fn, label));
}

export interface SeaDropSupplyStats {
    totalSupply: number;
    maxSupply: number;
    remaining: number;
}

export async function getSeaDropCollectionSupply(
    nftContract: string,
    provider: JsonRpcProvider
): Promise<SeaDropSupplyStats | null> {
    for (const router of SEADROP_ROUTERS) {
        try {
            const contract = new Contract(router, SEADROP_DETECT_ABI, provider);
            const stats = await contract.getMintStats(nftContract, ZeroAddress);
            const totalSupply = Number(stats.currentTotalSupply);
            const maxSupply = Number(stats.maxSupply);
            if (maxSupply <= 0) continue;
            return {
                totalSupply,
                maxSupply,
                remaining: Math.max(0, maxSupply - totalSupply),
            };
        } catch {
            /* try next router */
        }
    }
    return null;
}

async function simulateDirectMint(
    contractAddress: string,
    selector: string,
    provider: JsonRpcProvider
): Promise<boolean> {
    try {
        const calldata = encodeDirectMintCalldata(selector, 1);
        await pacedRpc('staleMint/simulate', async () =>
            provider.estimateGas({
                to: contractAddress,
                data: calldata,
                value: '0x0',
                from: SIM_FROM,
            })
        );
        return true;
    } catch {
        return false;
    }
}

async function simulateSeaDropMint(
    router: string,
    nftContract: string,
    provider: JsonRpcProvider
): Promise<boolean> {
    const coder = AbiCoder.defaultAbiCoder();
    const calldata =
        '0x161ac21f' +
        coder
            .encode(
                ['address', 'address', 'address', 'uint256'],
                [nftContract, ZeroAddress, ZeroAddress, 1]
            )
            .slice(2);

    try {
        await pacedRpc('staleMint/simulateSeaDrop', async () =>
            provider.estimateGas({
                to: router,
                data: calldata,
                value: '0x0',
                from: SIM_FROM,
            })
        );
        return true;
    } catch {
        return false;
    }
}

function buildHit(
    candidate: ReservoirCandidate,
    fields: {
        mintType: MintType;
        mintPriceEth: string;
        totalSupply: number;
        maxSupply: number;
        mintStillSimulates: boolean;
        seaDropActive: boolean;
    }
): VerifiedMintHit {
    const remaining = Math.max(0, fields.maxSupply - fields.totalSupply);
    const percentMinted =
        fields.maxSupply > 0 ? Math.round((fields.totalSupply / fields.maxSupply) * 1000) / 10 : 0;

    const slug = candidate.slug;
    const openseaUrl = slug
        ? `https://opensea.io/collection/${slug}`
        : `https://opensea.io/assets/ethereum/${candidate.contract}`;

    return {
        contract: candidate.contract,
        name: candidate.name,
        slug: candidate.slug,
        mintType: fields.mintType,
        mintPriceEth: fields.mintPriceEth,
        totalSupply: fields.totalSupply,
        maxSupply: fields.maxSupply,
        remaining,
        percentMinted,
        lastMintDaysAgo: candidate.lastMintDaysAgo,
        volume7dEth: candidate.volume7dEth,
        volumeAllTimeEth: candidate.volumeAllTimeEth,
        salesCount7d: candidate.salesCount7d,
        floorEth: candidate.floorEth,
        mintStillSimulates: fields.mintStillSimulates,
        seaDropActive: fields.seaDropActive,
        openseaUrl,
        etherscanUrl: `https://etherscan.io/address/${candidate.contract}`,
        verifiedAt: new Date().toISOString(),
    };
}

export async function verifyMintCandidate(
    candidate: ReservoirCandidate,
    provider: JsonRpcProvider,
    options: ScanOptions
): Promise<VerifiedMintHit | null> {
    if (!ETH_ADDRESS.test(candidate.contract)) return null;

    const code = await pacedRpc('staleMint/code', async () => provider.getCode(candidate.contract));
    if (!code || code === '0x') return null;

    const seaDrop = await findSeaDropPublicDrop(candidate.contract, provider);
    if (seaDrop) {
        const unitPrice = seaDrop.mintPrice;
        if (options.freeOnly && unitPrice > 0n) {
            /* fall through to direct path */
        } else {
            const supply = await getSeaDropCollectionSupply(candidate.contract, provider);
            if (!supply || supply.remaining <= 0) return null;

            if (options.minRemaining > 0 && supply.remaining < options.minRemaining) return null;
            if (options.maxRemaining > 0 && supply.remaining > options.maxRemaining) return null;
            if (options.minMaxSupply > 0 && supply.maxSupply < options.minMaxSupply) return null;
            if (options.maxMaxSupply > 0 && supply.maxSupply > options.maxMaxSupply) return null;

            let mintStillSimulates = true;
            if (!options.skipSimulation && (seaDrop.isActive || unitPrice === 0n)) {
                mintStillSimulates = await simulateSeaDropMint(seaDrop.router, candidate.contract, provider);
            }

            if (!options.skipSimulation && !mintStillSimulates && !seaDrop.isActive) {
                return null;
            }

            return buildHit(candidate, {
                mintType: 'seadrop',
                mintPriceEth: formatEther(unitPrice),
                totalSupply: supply.totalSupply,
                maxSupply: supply.maxSupply,
                mintStillSimulates,
                seaDropActive: seaDrop.isActive,
            });
        }
    }

    const info = await detectMintInfo(candidate.contract, provider, 1, SIM_FROM);
    if (!info || info.isSoldOut) return null;

    const totalSupply = info.totalSupply ? Number(info.totalSupply) : candidate.tokenCount;
    const maxSupply = info.maxSupply ? Number(info.maxSupply) : candidate.maxSupply ?? 0;
    if (maxSupply <= 0) return null;

    const remaining = Math.max(0, maxSupply - totalSupply);
    if (remaining <= 0) return null;
    if (options.minRemaining > 0 && remaining < options.minRemaining) return null;
    if (options.maxRemaining > 0 && remaining > options.maxRemaining) return null;
    if (options.minMaxSupply > 0 && maxSupply < options.minMaxSupply) return null;
    if (options.maxMaxSupply > 0 && maxSupply > options.maxMaxSupply) return null;

    const unitPrice = info.price;
    if (options.freeOnly && unitPrice > 0n) return null;

    let mintStillSimulates = true;
    if (!options.skipSimulation) {
        mintStillSimulates = await simulateDirectMint(
            candidate.contract,
            info.mintSelector,
            provider
        );
        if (!mintStillSimulates) return null;
    }

    return buildHit(candidate, {
        mintType: 'direct',
        mintPriceEth: formatEther(unitPrice),
        totalSupply,
        maxSupply,
        mintStillSimulates,
        seaDropActive: false,
    });
}

export async function enrichCandidateFromReservoir(
    candidate: ReservoirCandidate
): Promise<ReservoirCandidate> {
    if (candidate.slug && candidate.volume7dEth > 0) return candidate;

    try {
        const { reservoirRequestHeaders } = await import('../../config/reservoir.js');
        const headers: Record<string, string> = {
            Accept: 'application/json',
            ...reservoirRequestHeaders(),
        };
        const url = `https://api.reservoir.tools/collections/v7?id=${candidate.contract}&includeSalesCount=true`;
        const res = await fetch(url, { headers });
        if (!res.ok) return candidate;
        const data = (await res.json()) as { collections?: Array<Record<string, unknown>> };
        const raw = data.collections?.[0];
        if (!raw) return candidate;

        const { mapRawCollection } = await import('./reservoirSeed.js');
        return { ...candidate, ...mapRawCollection(raw as unknown as ReservoirCollectionRaw) };
    } catch {
        return candidate;
    }
}
