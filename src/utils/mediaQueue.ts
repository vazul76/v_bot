import logger from './logger';

const DEFAULT_CONCURRENCY = 2;
const DEFAULT_MAX_PENDING = 10;

type MediaTask<T> = () => Promise<T>;

type RunOptions = {
    onQueued?: (position: number) => void | Promise<void>;
};

type QueueItem = {
    label: string;
    task: MediaTask<unknown>;
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
};

export class MediaQueueFullError extends Error {
    code = 'MEDIA_QUEUE_FULL';

    constructor(message = 'Antrian media penuh') {
        super(message);
        this.name = 'MediaQueueFullError';
    }
}

/**
 * Antrian global untuk proses media berat (yt-dlp, ffmpeg, download/upload
 * media besar). Tujuannya membatasi berapa proses yang boleh jalan bersamaan
 * agar server kecil (mis. 3 vCPU / 4GB RAM) tidak kehabisan RAM/CPU.
 */
export class MediaQueue {
    maxConcurrent: number;
    maxPending: number;
    activeCount = 0;
    private pending: QueueItem[] = [];

    constructor() {
        this.maxConcurrent = this.readPositiveInt('MEDIA_QUEUE_CONCURRENCY', DEFAULT_CONCURRENCY);
        this.maxPending = this.readPositiveInt('MEDIA_QUEUE_MAX_PENDING', DEFAULT_MAX_PENDING);

        logger.info(`Media queue aktif: maksimal ${this.maxConcurrent} proses, ${this.maxPending} antrian`);
    }

    readPositiveInt(name: string, fallback: number): number {
        const raw = process.env[name];
        if (!raw) return fallback;

        const value = Number(raw);
        return Number.isInteger(value) && value > 0 ? value : fallback;
    }

    get pendingCount(): number {
        return this.pending.length;
    }

    isBusy(): boolean {
        return this.activeCount >= this.maxConcurrent;
    }

    isFull(): boolean {
        return this.pending.length >= this.maxPending;
    }

    async run<T>(label: string, task: MediaTask<T>, options: RunOptions = {}): Promise<T> {
        if (this.activeCount < this.maxConcurrent) {
            return this.execute(label, task);
        }

        if (this.isFull()) {
            throw new MediaQueueFullError(
                `Antrian media penuh (${this.pending.length} menunggu, ${this.activeCount} berjalan)`
            );
        }

        const position = this.pending.length + 1;

        logger.info(
            `[media-queue] ${label} masuk antrian ` +
            `(aktif ${this.activeCount}/${this.maxConcurrent}, menunggu ${position}/${this.maxPending})`
        );

        const promise = new Promise<T>((resolve, reject) => {
            this.pending.push({
                label,
                task: task as MediaTask<unknown>,
                resolve: resolve as (value: unknown) => void,
                reject
            });
        });

        if (options.onQueued) {
            try {
                const result = options.onQueued(position);
                if (result && typeof (result as Promise<void>).catch === 'function') {
                    (result as Promise<void>).catch((error: any) => {
                        logger.warn(
                            `[media-queue] gagal kirim notifikasi antrian ${label}:`,
                            error?.message || error
                        );
                    });
                }
            } catch (error: any) {
                logger.warn(
                    `[media-queue] gagal kirim notifikasi antrian ${label}:`,
                    error?.message || error
                );
            }
        }

        return promise;
    }

    private async execute<T>(label: string, task: MediaTask<T>): Promise<T> {
        this.activeCount++;
        logger.info(
            `[media-queue] mulai ${label} ` +
            `(aktif ${this.activeCount}/${this.maxConcurrent}, menunggu ${this.pending.length})`
        );

        try {
            return await task();
        } finally {
            this.activeCount--;
            logger.info(
                `[media-queue] selesai ${label} ` +
                `(aktif ${this.activeCount}/${this.maxConcurrent}, menunggu ${this.pending.length})`
            );
            this.dequeue();
        }
    }

    private dequeue(): void {
        if (this.activeCount >= this.maxConcurrent) return;

        const next = this.pending.shift();
        if (!next) return;

        this.execute(next.label, next.task).then(next.resolve, next.reject);
    }
}

export default new MediaQueue();
