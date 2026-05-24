import type { ReservoirCandidate, ScanOptions, VolumeWindow } from './types.js';

const ETH_ADDRESS = /^0x[a-f0-9]{40}$/;

export function extractContractAddress(collectionId: string): string | null {
    const id = collectionId.toLowerCase().trim();
    if (ETH_ADDRESS.test(id)) return id;
    const prefix = id.split(':')[0];
    return ETH_ADDRESS.test(prefix) ? prefix : null;
}

export function normalizeReservoirCollection(candidate: ReservoirCandidate): ReservoirCandidate | null {
    if (!ETH_ADDRESS.test(candidate.contract)) return null;
    return {
        ...candidate,
        contract: candidate.contract.toLowerCase(),
    };
}

export function getVolumeForWindow(candidate: ReservoirCandidate, window: VolumeWindow): number {
    switch (window) {
        case '1d':
            return candidate.volume1dEth;
        case '7d':
            return candidate.volume7dEth;
        case '30d':
            return candidate.volume30dEth;
        case 'all':
        default:
            return candidate.volumeAllTimeEth;
    }
}

export function passesMetadataFilters(candidate: ReservoirCandidate, options: ScanOptions): boolean {
    if (!ETH_ADDRESS.test(candidate.contract)) return false;

    if (options.minStaleDays > 0) {
        if (candidate.lastMintDaysAgo === null) return false;
        if (candidate.lastMintDaysAgo < options.minStaleDays) return false;
    }

    if (options.freeOnly) {
        const freeHint =
            candidate.hasFreeMintStage ||
            candidate.mintStagePriceEth === 0 ||
            candidate.mintStagePriceEth === null;
        if (!freeHint) return false;
    }

    const volume = getVolumeForWindow(candidate, options.volumeWindow);
    if (options.minVolumeEth > 0 && volume < options.minVolumeEth) return false;
    if (options.maxVolumeEth > 0 && volume > options.maxVolumeEth) return false;

    if (candidate.maxSupply !== null) {
        if (options.minMaxSupply > 0 && candidate.maxSupply < options.minMaxSupply) return false;
        if (options.maxMaxSupply > 0 && candidate.maxSupply > options.maxMaxSupply) return false;

        const remaining = candidate.maxSupply - candidate.tokenCount;
        if (remaining <= 0) return false;
        if (options.minRemaining > 0 && remaining < options.minRemaining) return false;
        if (options.maxRemaining > 0 && remaining > options.maxRemaining) return false;
    }

    if (candidate.floorEth !== null) {
        if (options.minFloorEth > 0 && candidate.floorEth < options.minFloorEth) return false;
        if (options.maxFloorEth > 0 && candidate.floorEth > options.maxFloorEth) return false;
    }

    return true;
}

export function filterMetadataCandidates(
    candidates: ReservoirCandidate[],
    options: ScanOptions
): ReservoirCandidate[] {
    return candidates.filter(c => passesMetadataFilters(c, options));
}
