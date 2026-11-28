import axios from 'axios';

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const DEFAULT_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 60 * 1000;

const cache = new Map();
const inFlight = new Map();

function normalizeUrl(rawUrl: any) {
    const value = String(rawUrl || '').trim();
    if (!value) return null;

    try {
        const parsed = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
        parsed.hash = '';
        return parsed.href;
    } catch {
        return null;
    }
}

function getFinalUrl(response: any, fallback: any) {
    return response?.request?.res?.responseUrl
        || response?.request?.responseURL
        || response?.config?.url
        || fallback;
}

function isBlockedPage(url: any) {
    const value = String(url || '');
    return /\/(?:accounts\/login|login|challenge|checkpoint|sorry|consent)(?:\/|$|\?)/i.test(value)
        || /[?&](?:next|redirect|url)=.*(?:login|challenge)/i.test(value);
}

function getRequestHeaders(url: any) {
    const headers: Record<string, string> = {
        'User-Agent': BROWSER_UA,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9'
    };

    try {
        const host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();

        if (host.includes('facebook.com') || host === 'fb.watch' || host === 'fb.com' || host === 'fb.me') {
            headers.Referer = 'https://www.facebook.com/';
        } else if (host.includes('instagram.com') || host === 'instagr.am') {
            headers.Referer = 'https://www.instagram.com/';
        } else if (host.includes('threads.com') || host.includes('threads.net')) {
            headers.Referer = 'https://www.threads.com/';
        } else if (host.includes('twitter.com') || host === 'x.com' || host === 't.co') {
            headers.Referer = 'https://x.com/';
        } else if (host.includes('youtube.com') || host === 'youtu.be') {
            headers.Referer = 'https://www.youtube.com/';
        } else if (host.includes('tiktok.com')) {
            headers.Referer = 'https://www.tiktok.com/';
        }
    } catch {
        // Abaikan referer kalau URL tidak bisa diparse.
    }

    return headers;
}

function isValidStatus(status: any) {
    return Number.isInteger(status) && status >= 200 && status < 400;
}

async function requestHead(url: any, timeoutMs: any) {
    return axios.head(url, {
        headers: getRequestHeaders(url),
        timeout: timeoutMs,
        maxRedirects: 5,
        validateStatus: () => true
    });
}

async function requestRange(url: any, timeoutMs: any) {
    const response = await axios.get(url, {
        headers: {
            ...getRequestHeaders(url),
            Range: 'bytes=0-0'
        },
        timeout: timeoutMs,
        maxRedirects: 5,
        responseType: 'stream',
        validateStatus: () => true
    });

    if (response.data && typeof response.data.destroy === 'function') {
        response.data.destroy();
    }

    return response;
}

function buildResult(ok: any, status: any, finalUrl: any, reason: any = '') {
    return {
        ok,
        status: status || null,
        finalUrl: finalUrl || null,
        reason
    };
}

async function performCheck(url: any, timeoutMs: any) {
    const deadline = Date.now() + timeoutMs;
    let lastReason = 'Tidak dapat mengakses link';

    try {
        const headResponse = await requestHead(url, timeoutMs);
        const headFinalUrl = getFinalUrl(headResponse, url);

        if (isValidStatus(headResponse.status) && !isBlockedPage(headFinalUrl)) {
            return buildResult(true, headResponse.status, headFinalUrl);
        }

        lastReason = isBlockedPage(headFinalUrl)
            ? 'Link mengarah ke halaman login atau challenge'
            : `HTTP ${headResponse.status}`;
    } catch (error: any) {
        lastReason = error.code === 'ECONNABORTED'
            ? 'Pengecekan link timeout'
            : error.message;
    }

    const remainingMs = deadline - Date.now();

    if (remainingMs <= 0) {
        return buildResult(false, null, url, lastReason);
    }

    try {
        const getResponse = await requestRange(url, remainingMs);
        const getResponseFinalUrl = getFinalUrl(getResponse, url);

        if (isValidStatus(getResponse.status) && !isBlockedPage(getResponseFinalUrl)) {
            return buildResult(true, getResponse.status, getResponseFinalUrl);
        }

        return buildResult(
            false,
            getResponse.status,
            getResponseFinalUrl,
            isBlockedPage(getResponseFinalUrl)
                ? 'Link mengarah ke halaman login atau challenge'
                : `HTTP ${getResponse.status}`
        );
    } catch (error: any) {
        return buildResult(
            false,
            null,
            url,
            error.code === 'ECONNABORTED' ? 'Pengecekan link timeout' : error.message
        );
    }
}

async function checkUrlAccessible(rawUrl: any, options: any = {}) {
    const url = normalizeUrl(rawUrl);
    if (!url) {
        return buildResult(false, null, null, 'Format link tidak valid');
    }

    const timeoutMs = Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS;
    const cached = cache.get(url);

    if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
    }

    if (inFlight.has(url)) {
        return inFlight.get(url);
    }

    const pending = performCheck(url, timeoutMs)
        .then((result: any) => {
            cache.set(url, {
                value: result,
                expiresAt: Date.now() + (result.ok ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS)
            });
            return result;
        })
        .finally(() => {
            inFlight.delete(url);
        });

    inFlight.set(url, pending);
    return pending;
}

function clearCache() {
    cache.clear();
    inFlight.clear();
}

export default {
    checkUrlAccessible,
    clearCache
};
