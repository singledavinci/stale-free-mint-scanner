import fs from 'node:fs';
import path from 'node:path';
import type { ScanCheckpoint, ScanOptions } from './types.js';

export function loadCheckpoint(checkpointPath: string): ScanCheckpoint | null {
    try {
        if (!fs.existsSync(checkpointPath)) return null;
        const raw = fs.readFileSync(checkpointPath, 'utf8');
        const data = JSON.parse(raw) as ScanCheckpoint;
        if (data.version !== 1) return null;
        return data;
    } catch {
        return null;
    }
}

export function saveCheckpoint(checkpointPath: string, state: ScanCheckpoint): void {
    const dir = path.dirname(checkpointPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
        checkpointPath,
        JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2)
    );
}

export function createEmptyCheckpoint(options: ScanOptions): ScanCheckpoint {
    return {
        version: 1,
        options,
        reservoirContinuation: null,
        seededCount: 0,
        verifiedContracts: [],
        metadataCandidates: [],
        hits: [],
        completed: false,
        updatedAt: new Date().toISOString(),
    };
}

export function writeReport(outputPath: string, report: object): void {
    const dir = path.dirname(outputPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
}

export function writeCsv(outputPath: string, csv: string): void {
    const dir = path.dirname(outputPath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(outputPath, csv);
}
