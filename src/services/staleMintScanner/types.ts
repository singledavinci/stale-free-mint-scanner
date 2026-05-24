export type VolumeWindow = '1d' | '7d' | '30d' | 'all';
export type SortBy = 'remaining' | 'volume7d' | 'staleDays' | 'floor' | 'volumeAll';

export interface ScanOptions {
    minStaleDays: number;
    freeOnly: boolean;
    minRemaining: number;
    maxRemaining: number;
    minVolumeEth: number;
    maxVolumeEth: number;
    volumeWindow: VolumeWindow;
    minMaxSupply: number;
    maxMaxSupply: number;
    minFloorEth: number;
    maxFloorEth: number;
    seedLimit: number;
    verifyLimit: number;
    sortBy: SortBy;
    output: string;
    checkpointPath: string;
    resume: boolean;
    dryRun: boolean;
    skipSimulation: boolean;
    contracts: string[];
    reservoirDelayMs: number;
    rpcSeedBlocks: number;
    rpcSeed: boolean;
}

export interface ReservoirMintStage {
    kind?: string;
    price?: { amount?: { native?: number; decimal?: number; raw?: string } };
    maxMintsPerWallet?: number;
    maxSupply?: number;
    startTime?: number;
    endTime?: number;
}

export interface ReservoirCollectionRaw {
    id: string;
    name?: string;
    slug?: string;
    tokenCount?: string | number;
    lastMintTimestamp?: number;
    contractDeployedAt?: string;
    mintStages?: ReservoirMintStage[];
    volume?: Record<string, number | string | undefined>;
    salesCount?: Record<string, number | string | undefined>;
    floorAsk?: { price?: { amount?: { native?: number } } };
    primaryContract?: string;
    chainId?: number;
}

export interface ReservoirCandidate {
    contract: string;
    name: string;
    slug: string;
    tokenCount: number;
    maxSupply: number | null;
    lastMintTimestamp: number | null;
    lastMintDaysAgo: number | null;
    volume1dEth: number;
    volume7dEth: number;
    volume30dEth: number;
    volumeAllTimeEth: number;
    salesCount7d: number;
    floorEth: number | null;
    hasFreeMintStage: boolean;
    mintStagePriceEth: number | null;
}

export type MintType = 'seadrop' | 'direct';

export interface VerifiedMintHit {
    contract: string;
    name: string;
    slug: string;
    mintType: MintType;
    mintPriceEth: string;
    totalSupply: number;
    maxSupply: number;
    remaining: number;
    percentMinted: number;
    lastMintDaysAgo: number | null;
    volume7dEth: number;
    volumeAllTimeEth: number;
    salesCount7d: number;
    floorEth: number | null;
    mintStillSimulates: boolean;
    seaDropActive: boolean;
    openseaUrl: string;
    etherscanUrl: string;
    verifiedAt: string;
}

export interface ScanCheckpoint {
    version: 1;
    options: ScanOptions;
    reservoirContinuation: string | null;
    seededCount: number;
    verifiedContracts: string[];
    metadataCandidates: ReservoirCandidate[];
    hits: VerifiedMintHit[];
    completed: boolean;
    updatedAt: string;
}

export interface ScanReport {
    scannedAt: string;
    options: ScanOptions;
    seedCount: number;
    verifiedCount: number;
    hitCount: number;
    hits: VerifiedMintHit[];
}
