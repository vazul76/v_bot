import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import logger from './logger';

const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000;
const DEFAULT_MAX_BYTES = 512 * 1024 * 1024;
const DEFAULT_MAX_ENTRIES = 200;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

function positiveInt(value: any, fallback: any) {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

class ViewOnceCache {    dir: any;
    entries: any;
    maxBytes: any;
    maxEntries: any;
    timer: any;
    totalBytes: any;
    ttlMs: any;

    constructor(options: any = {}) {
        this.ttlMs = positiveInt(options.ttlMs ?? process.env.VIEW_ONCE_CACHE_TTL_MS, DEFAULT_TTL_MS);
        this.maxBytes = positiveInt(options.maxBytes ?? process.env.VIEW_ONCE_CACHE_MAX_BYTES, DEFAULT_MAX_BYTES);
        this.maxEntries = positiveInt(options.maxEntries ?? process.env.VIEW_ONCE_CACHE_MAX_ENTRIES, DEFAULT_MAX_ENTRIES);
        this.dir = options.dir || process.env.VIEW_ONCE_CACHE_DIR || path.join(__dirname, '../../temp/viewonce');

        this.entries = new Map();
        this.totalBytes = 0;

        fs.mkdirSync(this.dir, { recursive: true });
        this.cleanup().catch(() => {});

        this.timer = setInterval(() => {
            this.cleanup().catch(() => {});
        }, CLEANUP_INTERVAL_MS);

        if (typeof this.timer.unref === 'function') {
            this.timer.unref();
        }
    }

    filePathFor(id: any) {
        const hash = crypto.createHash('sha1').update(String(id)).digest('hex');
        return path.join(this.dir, `${hash}.bin`);
    }

    async put(id: any, buffer: any, meta: any = {}) {
        if (!id || !Buffer.isBuffer(buffer) || buffer.length === 0) return null;

        if (buffer.length > this.maxBytes) {
            logger.warn(`Media sekali lihat terlalu besar untuk cache: ${buffer.length} bytes`);
            return null;
        }

        await this.remove(id);

        const filePath = this.filePathFor(id);

        try {
            await fs.promises.writeFile(filePath, buffer);
        } catch (error: any) {
            logger.warn('Gagal menyimpan cache media sekali lihat:', error.message);
            return null;
        }

        const now = Date.now();
        const entry = {
            id: String(id),
            filePath,
            size: buffer.length,
            type: meta.type || 'unknown',
            mimetype: meta.mimetype || '',
            caption: meta.caption || '',
            createdAt: now,
            expiresAt: now + this.ttlMs
        };

        this.entries.set(entry.id, entry);
        this.totalBytes += entry.size;
        await this.enforceLimits();

        return entry;
    }

    async get(id: any) {
        const key = String(id);
        const entry = this.entries.get(key);

        if (!entry) return null;

        if (entry.expiresAt <= Date.now()) {
            await this.remove(key);
            return null;
        }

        return entry;
    }

    async read(id: any) {
        const entry = await this.get(id);
        if (!entry) return null;

        try {
            const buffer = await fs.promises.readFile(entry.filePath);
            return { ...entry, buffer };
        } catch (error: any) {
            logger.warn('Gagal membaca cache media sekali lihat:', error.message);
            await this.remove(id);
            return null;
        }
    }

    async remove(id: any) {
        const key = String(id);
        const entry = this.entries.get(key);
        if (!entry) return false;

        this.entries.delete(key);
        this.totalBytes = Math.max(0, this.totalBytes - entry.size);

        try {
            await fs.promises.unlink(entry.filePath);
        } catch {
            // File mungkin sudah terhapus.
        }

        return true;
    }

    async enforceLimits() {
        while (this.entries.size > this.maxEntries || this.totalBytes > this.maxBytes) {
            let oldest = null;

            for (const entry of this.entries.values()) {
                if (!oldest || entry.createdAt < oldest.createdAt) {
                    oldest = entry;
                }
            }

            if (!oldest) break;
            await this.remove(oldest.id);
        }
    }

    async cleanup() {
        const now = Date.now();
        const expiredIds = [];

        for (const [id, entry] of this.entries.entries()) {
            if (entry.expiresAt <= now) expiredIds.push(id);
        }

        for (const id of expiredIds) {
            await this.remove(id);
        }

        await this.cleanupOrphanFiles(now);
    }

    async cleanupOrphanFiles(now: any) {
        try {
            const files = await fs.promises.readdir(this.dir);

            for (const fileName of files) {
                const filePath = path.join(this.dir, fileName);

                try {
                    const stat = await fs.promises.stat(filePath);
                    if (now - stat.mtimeMs > this.ttlMs) {
                        await fs.promises.unlink(filePath);
                    }
                } catch {
                    // Abaikan file yang sudah hilang atau tidak bisa diakses.
                }
            }
        } catch {
            // Folder cache mungkin belum siap.
        }
    }

    async clear() {
        for (const id of Array.from(this.entries.keys())) {
            await this.remove(id);
        }
    }

    async shutdown() {
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }

        await this.clear();
    }

    stats() {
        return {
            entries: this.entries.size,
            totalBytes: this.totalBytes,
            maxBytes: this.maxBytes,
            maxEntries: this.maxEntries,
            ttlMs: this.ttlMs
        };
    }
}

export default new ViewOnceCache();
export { ViewOnceCache };
