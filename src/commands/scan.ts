import type { Msg, Sock, CommandDefinition } from '../types';
import axios from 'axios';
import FormData from 'form-data';
import crypto from 'crypto';
import config from '../config';
import helpers from '../utils/helpers';
import logger from '../utils/logger';

const VT_BASE_URL = 'https://www.virustotal.com/api/v3';
const MAX_DIRECT_UPLOAD = 32 * 1024 * 1024; // 32MB

class ScanCommand {    apiKey: any;
    commands: CommandDefinition[];

    constructor() {
        this.apiKey = config.vtApiKey;
        this.commands = [
            { name: 'scan', method: 'handle', description: 'Scan VirusTotal (File/URL/Hash)' }
        ];
    }

    async handle(msg: any, sock: any, body: any) {
        try {
            if (!this.apiKey) {
                await helpers.replyWithTyping(sock, msg, 'VT_API_KEY belum diset. Tambahkan ke .env atau docker-compose.');
                return;
            }

            await helpers.reactCommandReceived(sock, msg);

            const quoted = await helpers.getQuotedMessage(msg);
            const mediaTarget = this.getMediaTarget(msg, quoted);
            const query = body.replace(/^\/scan\s*/i, '').trim();

            if (mediaTarget) {
                await helpers.reactProcessing(sock, msg);
                return await this.scanFile(mediaTarget, msg, sock);
            }

            if (this.isUrl(query)) {
                await helpers.reactProcessing(sock, msg);
                return await this.scanUrl(query, msg, sock);
            }

            if (this.isHash(query)) {
                await helpers.reactProcessing(sock, msg);
                return await this.scanByHash(query, msg, sock);
            }

            await helpers.replyWithTyping(sock, msg, 'Gunakan /scan dengan lampiran file / reply media, URL, atau hash (md5/sha1/sha256).');
            await helpers.reactError(sock, msg);
        } catch (error: any) {
            logger.error('Error in /scan:', error);
            await helpers.reactError(sock, msg);
            await helpers.replyWithTyping(sock, msg, 'Gagal menjalankan scan. Coba lagi nanti.');
        }
    }

    getMediaTarget(msg: any, quoted: any) {
        // FIX: Handle documentWithCaptionMessage dan message types lain dengan caption
        const hasMedia = (m: any) => {
            if (!m) return false;

            // Check direct message types
            if (m.documentMessage || m.imageMessage || m.videoMessage || m.stickerMessage || m.audioMessage) {
                return true;
            }

            // NEW:  Check caption wrapper messages
            if (m.documentWithCaptionMessage?.message?.documentMessage) {
                return true;
            }
            if (m.imageWithCaptionMessage?.message?.imageMessage) {
                return true;
            }
            if (m.videoWithCaptionMessage?.message?.videoMessage) {
                return true;
            }

            return false;
        };

        const extractMedia = (m: any) => {
            if (!m) return null;

            // Direct messages
            if (m.documentMessage || m.imageMessage || m.videoMessage || m.stickerMessage || m.audioMessage) {
                return m;
            }

            // NEW: Extract from caption wrappers
            if (m.documentWithCaptionMessage?.message) {
                return m.documentWithCaptionMessage.message;
            }
            if (m.imageWithCaptionMessage?.message) {
                return m.imageWithCaptionMessage.message;
            }
            if (m.videoWithCaptionMessage?.message) {
                return m.videoWithCaptionMessage.message;
            }

            return null;
        };

        // Check current message
        if (hasMedia(msg.message)) {
            const extractedMessage = extractMedia(msg.message);
            if (extractedMessage) {
                return {
                    key: msg.key,
                    message: extractedMessage
                };
            }
        }

        // Check quoted message
        if (quoted?.message && hasMedia(quoted.message)) {
            const extractedMessage = extractMedia(quoted.message);
            if (extractedMessage) {
                return {
                    key: {
                        remoteJid: msg.key.remoteJid,
                        id: quoted.id,
                        fromMe: false,
                        participant: quoted.sender
                    },
                    message: extractedMessage
                };
            }
        }

        return null;
    }

    async scanFile(targetMsg: any, originalMsg: any, sock: any) {
        try {
            await helpers.reactProcessing(sock, originalMsg);

            const buffer = await helpers.downloadMedia(sock, targetMsg);

            if (!buffer) {
                await helpers.replyWithTyping(sock, originalMsg, 'Tidak bisa mengambil media. Kirim ulang file atau reply dengan /scan.');
                return await helpers.reactError(sock, originalMsg);
            }

            const fileSize = buffer.length;
            if (fileSize > MAX_DIRECT_UPLOAD) {
                await helpers.replyWithTyping(sock, originalMsg, 'File lebih besar dari 32MB. Endpoint free hanya mendukung sampai 32MB.');
                return await helpers.reactError(sock, originalMsg);
            }

            const fileName = this.extractFileName(targetMsg) || 'file.bin';
            const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
            logger.info(`Scanning file ${fileName} (sha256=${sha256})`);

            const existing = await this.safeGetFileReport(sha256);
            if (existing) {
                const text = this.formatReport(existing.attributes?.last_analysis_stats, existing.attributes?.last_analysis_results, {
                    title: `File name: ${fileName}`,
                    type: existing.attributes?.type_description || 'Unknown',
                    size: this.formatSize(existing.attributes?.size || fileSize),
                    link: `https://www.virustotal.com/gui/file/${existing.id || sha256}`
                });
                await helpers.replyWithTyping(sock, originalMsg, text);
                return await helpers.reactSuccess(sock, originalMsg);
            }

            const analysisId = await this.uploadFile(buffer, fileName);
            if (!analysisId) {
                await helpers.replyWithTyping(sock, originalMsg, 'Upload ke VirusTotal gagal.');
                return await helpers.reactError(sock, originalMsg);
            }

            const analysis = await this.pollAnalysis(analysisId);
            if (!analysis) {
                await helpers.replyWithTyping(sock, originalMsg, 'Analisis belum selesai atau gagal.');
                return await helpers.reactError(sock, originalMsg);
            }

            const stats = analysis.attributes?.stats;
            const results = analysis.attributes?.results;
            const text = this.formatReport(stats, results, {
                title: `File name: ${fileName}`,
                type: analysis.attributes?.type || 'File',
                size: this.formatSize(fileSize),
                link: `https://www.virustotal.com/gui/analysis/${analysis.id}`
            });

            await helpers.replyWithTyping(sock, originalMsg, text);
            await helpers.reactSuccess(sock, originalMsg);
        } catch (error: any) {
            logger.error('Error scanning file:', error);
            await helpers.reactError(sock, originalMsg);
            await helpers.replyWithTyping(sock, originalMsg, 'Gagal menganalisis file. Coba lagi nanti.');
        }
    }

    async scanUrl(url: any, msg: any, sock: any) {
        logger.info(`Scanning URL: ${url}`);
        const encodedUrl = Buffer.from(url, 'utf8')
            .toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '');

        const existing = await this.safeGetUrlReport(encodedUrl);
        if (existing) {
            const text = this.formatReport(existing.attributes?.last_analysis_stats, existing.attributes?.last_analysis_results, {
                title: `URL: ${url}`,
                type: 'URL',
                size: '-',
                link: `https://www.virustotal.com/gui/url/${existing.id}`
            });
            await helpers.replyWithTyping(sock, msg, text);
            return await helpers.reactSuccess(sock, msg);
        }

        const analysisId = await this.submitUrl(url);
        if (!analysisId) {
            await helpers.replyWithTyping(sock, msg, 'Gagal submit URL ke VirusTotal.');
            return await helpers.reactError(sock, msg);
        }

        const analysis = await this.pollAnalysis(analysisId);
        if (!analysis) {
            await helpers.replyWithTyping(sock, msg, 'Analisis URL belum selesai atau gagal.');
            return await helpers.reactError(sock, msg);
        }

        const stats = analysis.attributes?.stats;
        const results = analysis.attributes?.results;
        const text = this.formatReport(stats, results, {
            title: `URL: ${url}`,
            type: 'URL',
            size: '-',
            link: `https://www.virustotal.com/gui/url/${analysis.id}`
        });

        await helpers.replyWithTyping(sock, msg, text);
        await helpers.reactSuccess(sock, msg);
    }

    async scanByHash(hash: any, msg: any, sock: any) {
        logger.info(`Scanning by hash: ${hash}`);
        const report = await this.safeGetFileReport(hash);

        if (!report) {
            await helpers.replyWithTyping(sock, msg, 'Hash tidak ditemukan di VirusTotal. Coba upload file-nya dengan /scan file.');
            return await helpers.reactError(sock, msg);
        }

        const text = this.formatReport(report.attributes?.last_analysis_stats, report.attributes?.last_analysis_results, {
            title: `Hash: ${hash}`,
            type: report.attributes?.type_description || 'Unknown',
            size: this.formatSize(report.attributes?.size || 0),
            link: `https://www.virustotal.com/gui/file/${report.id || hash}`
        });

        await helpers.replyWithTyping(sock, msg, text);
        await helpers.reactSuccess(sock, msg);
    }

    async safeGetFileReport(hash: any) {
        try {
            const { data } = await axios.get(`${VT_BASE_URL}/files/${hash}`, {
                headers: { 'x-apikey': this.apiKey }
            });
            return data.data;
        } catch (error: any) {
            const status = error.response?.status;
            const vtMessage = error.response?.data?.error?.message;
            const retryAfter = error.response?.headers?.['retry-after'];

            if (status === 404) return null;
            if (status === 401 || status === 403) {
                logger.warn('Get file report auth failed', { status, message: vtMessage || error.message });
            } else if (status === 429) {
                logger.warn('Get file report rate-limited', { status, retryAfter, message: vtMessage || error.message });
            } else if (status >= 500) {
                logger.warn('Get file report server error', { status, message: vtMessage || error.message });
            } else {
                logger.warn('Get file report failed', { status, message: vtMessage || error.message });
            }
            return null;
        }
    }

    async safeGetUrlReport(encodedId: any) {
        try {
            const { data } = await axios.get(`${VT_BASE_URL}/urls/${encodedId}`, {
                headers: { 'x-apikey': this.apiKey }
            });
            return data.data;
        } catch (error: any) {
            const status = error.response?.status;
            const vtMessage = error.response?.data?.error?.message;
            const retryAfter = error.response?.headers?.['retry-after'];

            if (status === 404) return null;
            if (status === 401 || status === 403) {
                logger.warn('Get URL report auth failed', { status, message: vtMessage || error.message });
            } else if (status === 429) {
                logger.warn('Get URL report rate-limited', { status, retryAfter, message: vtMessage || error.message });
            } else if (status >= 500) {
                logger.warn('Get URL report server error', { status, message: vtMessage || error.message });
            } else {
                logger.warn('Get URL report failed', { status, message: vtMessage || error.message });
            }
            return null;
        }
    }

    async uploadFile(buffer: any, fileName: any) {
        try {
            const form = new FormData();
            form.append('file', buffer, { filename: fileName });

            const { data } = await axios.post(`${VT_BASE_URL}/files`, form, {
                headers: {
                    ...form.getHeaders(),
                    'x-apikey': this.apiKey
                }
            });

            return data.data?.id || null;
        } catch (error: any) {
            const status = error.response?.status;
            const vtMessage = error.response?.data?.error?.message;
            logger.error('Upload file failed:', {
                status,
                message: vtMessage || error.message,
                code: error.code
            });
            return null;
        }
    }

    async submitUrl(url: any) {
        try {
            const form = new FormData();
            form.append('url', url);

            const { data } = await axios.post(`${VT_BASE_URL}/urls`, form, {
                headers: {
                    ...form.getHeaders(),
                    'x-apikey': this.apiKey
                }
            });

            return data.data?.id || null;
        } catch (error: any) {
            logger.error('Submit URL failed:', error.response?.status, error.message);
            return null;
        }
    }


    async pollAnalysis(id: any) {
        const maxAttempts = 10;
        const minDelay = 15000;
        const maxDelay = 60000;

        const computeRateLimitDelay = (headers: any, fallback: any) => {
            const retryAfterSec = Number(headers?.['retry-after']);
            if (Number.isFinite(retryAfterSec)) return Math.max(retryAfterSec * 1000, minDelay);

            const resetEpochSec = Number(headers?.['x-ratelimit-reset']);
            if (Number.isFinite(resetEpochSec)) {
                const resetMs = resetEpochSec * 1000 - Date.now();
                if (resetMs > 0) return Math.max(resetMs, minDelay);
            }

            return Math.max(fallback ?? minDelay, minDelay);
        };

        let delay = minDelay;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                const response = await axios.get(`${VT_BASE_URL}/analyses/${id}`, {
                    headers: { 'x-apikey': this.apiKey }
                });

                const status = response.data?.data?.attributes?.status;
                if (status === 'completed') {
                    return response.data?.data;
                }

                const waitMs = computeRateLimitDelay(response.headers, delay);
                await helpers.sleep(waitMs);
                delay = Math.min(Math.ceil(waitMs * 1.2), maxDelay);
            } catch (error: any) {
                const isRateLimit = error.response?.status === 429;
                const waitMs = computeRateLimitDelay(error.response?.headers, delay);
                logger.warn(
                    isRateLimit ? 'Polling analysis rate-limited' : 'Polling analysis failed',
                    {
                        status: error.response?.status,
                        message: error.message
                    }
                );
                await helpers.sleep(waitMs);
                delay = Math.min(Math.ceil(waitMs * 1.2), maxDelay);
            }
        }

        return null;
    }

    formatReport(stats: any = {}, results: any = {}, meta: any = {}) {
        const totalEngines = Object.keys(results || {}).length || Object.values(stats || {}).reduce((acc: any, n: any) => acc + (n || 0), 0) || 0;
        const detections = (stats.malicious || 0) + (stats.suspicious || 0);

        const engines = this.pickEngines(results, 25);
        const engineLines = engines.length ? engines.join('\n') : 'Tidak ada detail engine.';

        return [
            `Detections: ${detections} / ${totalEngines || '?? '}`,
            '',
            engineLines,
            '',
            `Judul: ${meta.title || 'Scan result'}`,
            `Tipe: ${meta.type || '-'}`,
            `Ukuran: ${meta.size || '-'}`,
            '',
            'Catatan: "Undetected" berarti engine tidak menemukan apa-apa, bukan jaminan aman.',
            '',
            `Link VirusTotal: ${meta.link || 'https://www.virustotal.com/'}`
        ].join('\n');
    }

    pickEngines(results: any = {}, limit: any = 25) {
        const entries = Object.values(results || {});
        const CATEGORY_META: Record<string, { mark: string; label: string; weight: number }> = {
            malicious: { mark: '[malicious]', label: 'malicious', weight: 4 },
            suspicious: { mark: '[suspicious]', label: 'suspicious', weight: 3 },
            harmless: { mark: '[clean]', label: 'clean', weight: 2 },
            undetected: { mark: '[undetected]', label: 'undetected', weight: 1 },
            timeout: { mark: '[timeout]', label: 'timeout', weight: 0 },
            failed: { mark: '[failed]', label: 'failed', weight: 0 },
            'type-unsupported': { mark: '[unsupported]', label: 'unsupported', weight: 0 },
            default: { mark: '[unknown]', label: 'unknown', weight: 0 }
        };

        const score = (cat: any) => (CATEGORY_META[cat]?.weight ?? CATEGORY_META.default.weight);

        return entries
            .sort((a: any, b: any) => score(b.category) - score(a.category))
            .slice(0, limit)
            .map((r: any) => {
                const meta = CATEGORY_META[r.category] || CATEGORY_META.default;
                const detail = r.result ?? meta.label;
                return `${meta.mark} ${r.engine_name}${detail ? ` (${detail})` : ''}`;
            });
    }

    formatSize(bytes: any) {
        if (!bytes) return '-';
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), sizes.length - 1);
        return `${(bytes / 1024 ** i).toFixed(1)} ${sizes[i]}`;
    }

    extractFileName(msg: any) {
        // FIX:  Extract fileName from documentMessage
        return msg.message?.documentMessage?.fileName ||
            msg.message?.documentWithCaptionMessage?.message?.documentMessage?.fileName ||
            null;
    }

    isUrl(text: any) {
        if (!text) return false;
        try {
            const parsed = new URL(text.trim());
            const protocolOk = parsed.protocol === 'http:' || parsed.protocol === 'https:';
            return protocolOk && !!parsed.hostname;
        } catch (_: any) {
            return false;
        }
    }

    isHash(text: any) {
        if (!text) return false;
        const hex = text.toLowerCase();
        return (/^[a-f0-9]{32}$/.test(hex) || /^[a-f0-9]{40}$/.test(hex) || /^[a-f0-9]{64}$/.test(hex));
    }
}

export default new ScanCommand();