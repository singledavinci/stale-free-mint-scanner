export function getOpenSeaApiKey(): string | undefined {
    const key = process.env.OPENSEA_API_KEY?.trim();
    return key || undefined;
}

export function openSeaRequestHeaders(): Record<string, string> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const key = getOpenSeaApiKey();
    if (key) headers['x-api-key'] = key;
    return headers;
}
