/**
 * Minimal RPC rate limiter for standalone scanner.
 */

let rpcSerialTail: Promise<void> = Promise.resolve();

export async function withSerializedRpc<T>(fn: () => Promise<T>): Promise<T> {
    const queued = rpcSerialTail.then(async () => fn());
    rpcSerialTail = queued.then(
        () => undefined,
        () => undefined
    );
    return queued;
}

function isRateLimitedRpcError(err: unknown): boolean {
    const e = err as { message?: string; code?: number; error?: unknown };
    const msg = String(e?.message ?? err).toLowerCase();
    if (e?.code === 429 || e?.code === -32007) return true;
    return (
        msg.includes('429') ||
        msg.includes('rate limit') ||
        msg.includes('too many requests') ||
        msg.includes('compute units')
    );
}

export async function rpcRetry<T>(fn: () => Promise<T>, label = 'rpc'): Promise<T> {
    const attempts = parseInt(process.env.RPC_RETRY_ATTEMPTS || '4', 10);
    const baseMs = parseInt(process.env.RPC_RETRY_BASE_MS || '400', 10);
    let lastErr: unknown;
    for (let attempt = 0; attempt < attempts; attempt++) {
        try {
            return await fn();
        } catch (err) {
            lastErr = err;
            if (!isRateLimitedRpcError(err) || attempt === attempts - 1) throw err;
            const delay = baseMs * Math.pow(2, attempt) + Math.random() * 200;
            if (process.env.RPC_DEBUG === 'true') {
                console.debug(`[RPC/${label}] retry ${attempt + 1}/${attempts} in ${Math.round(delay)}ms`);
            }
            await new Promise(r => setTimeout(r, delay));
        }
    }
    throw lastErr;
}

export function getLinkMintRpcGapMs(): number {
    const v = parseInt(process.env.LINK_MINT_RPC_GAP_MS || '220', 10);
    return Number.isFinite(v) && v >= 0 ? v : 220;
}

export async function sleepRpcGap(ms?: number): Promise<void> {
    const gap = ms !== undefined ? ms : getLinkMintRpcGapMs();
    if (gap <= 0) return;
    await new Promise(r => setTimeout(r, gap));
}
