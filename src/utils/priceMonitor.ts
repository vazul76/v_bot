import fs from 'fs';
import path from 'path';
import axios from 'axios';
import type { Sock } from '../types';
import logger from './logger';
import notifTargets from './notifTargets';

const COINGECKO_URL = 'https://api.coingecko.com/api/v3/simple/price';
const DEFAULT_THRESHOLD_PERCENT = 1;
const DEFAULT_INTERVAL_MINUTES = 15;

type PriceState = {
    baselinePrice: number | null;
};

/**
 * Monitor harga BTC untuk notifikasi perubahan harga.
 *
 * - Target diambil dari `data/notif_targets.json` (fitur `btc`).
 * - Polling tiap `PRICE_ALERT_INTERVAL_MINUTES` (default 15 menit).
 * - Notif dikirim bila perubahan dari harga notif terakhir
 *   >= `PRICE_ALERT_THRESHOLD_PERCENT` (default 1%).
 * - Semua pesan tanpa emoji agar seragam di pribadi dan grup.
 *
 * Catatan: baseline harga disimpan terpisah di `data/price_notif.json`
 * (file ini juga di-gitignore).
 */
class PriceMonitor {
    sock: Sock | null = null;
    checkInterval: NodeJS.Timeout | null = null;
    dataDir: string;
    stateFile: string;
    baselinePrice: number | null = null;
    lastPrice: number | null = null;
    thresholdPercent: number;
    intervalMinutes: number;
    legacyTargets: string[] = [];

    constructor() {
        this.dataDir = path.join(__dirname, '../../data');
        this.stateFile = path.join(this.dataDir, 'price_notif.json');
        this.thresholdPercent = this.readNumberEnv('PRICE_ALERT_THRESHOLD_PERCENT', DEFAULT_THRESHOLD_PERCENT);
        this.intervalMinutes = this.readNumberEnv('PRICE_ALERT_INTERVAL_MINUTES', DEFAULT_INTERVAL_MINUTES);

        if (!fs.existsSync(this.dataDir)) {
            fs.mkdirSync(this.dataDir, { recursive: true });
        }

        this.loadState();
        this.migrateLegacyTargets();
    }

    readNumberEnv(name: string, fallback: number): number {
        const raw = process.env[name];
        if (!raw) return fallback;
        const value = Number(raw);
        return Number.isFinite(value) && value > 0 ? value : fallback;
    }

    loadState(): void {
        try {
            if (!fs.existsSync(this.stateFile)) return;

            const data = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
            if (typeof data.baselinePrice === 'number' && Number.isFinite(data.baselinePrice)) {
                this.baselinePrice = data.baselinePrice;
            }
            // Kompatibilitas versi lama yang menyimpan target di file ini.
            if (Array.isArray(data.targets)) {
                this.legacyTargets = data.targets.filter((target: any) => typeof target === 'string');
            }
            logger.info(`Loaded BTC notif state (baseline: ${this.baselinePrice ?? '-'})`);
        } catch (error: any) {
            logger.warn('Failed to load BTC notif state, starting fresh:', error.message);
            this.baselinePrice = null;
        }
    }

    /**
     * Pindahkan target dari format lama (`data/price_notif.json`) ke store
     * bersama `data/notif_targets.json` (fitur btc).
     */
    migrateLegacyTargets(): void {
        if (!this.legacyTargets.length) return;

        let migrated = 0;
        for (const raw of this.legacyTargets) {
            const jid = notifTargets.normalizeTarget(raw);
            if (!jid) continue;
            const result = notifTargets.addTarget('btc', jid);
            if (result.ok && result.added) migrated++;
        }

        this.legacyTargets = [];
        this.saveState();
        logger.info(`Migrated ${migrated} legacy BTC notif target(s) to notif_targets.json`);
    }

    saveState(): boolean {
        try {
            const state: PriceState = { baselinePrice: this.baselinePrice };
            fs.writeFileSync(this.stateFile, JSON.stringify(state, null, 2), 'utf8');
            return true;
        } catch (error: any) {
            logger.error('Failed to save BTC notif state:', error.message);
            return false;
        }
    }

    resetBaseline(): void {
        this.baselinePrice = null;
        this.saveState();
    }

    getBtcTargets(): string[] {
        return notifTargets.getTargets('btc');
    }

    start(sock: Sock): void {
        this.sock = sock;
        this.stop();

        logger.info(`Starting BTC price monitor (every ${this.intervalMinutes} min, threshold ${this.thresholdPercent}%)`);

        // Pengecekan periodik. Pengecekan pertama menunggu satu interval agar
        // tidak memicu notifikasi tepat saat bot baru terhubung.
        this.checkInterval = setInterval(() => {
            this.checkPrice().catch((error: any) => {
                logger.warn('BTC price check failed:', error.message);
            });
        }, this.intervalMinutes * 60 * 1000);

        // Bila sudah ada target tapi belum punya harga acuan, seed baseline
        // sekarang (tanpa notif) supaya alert pertama tidak tertunda 2 interval.
        if (this.getBtcTargets().length > 0 && this.baselinePrice === null) {
            this.checkPrice().catch((error: any) => {
                logger.warn('BTC baseline seed failed:', error.message);
            });
        }
    }

    stop(): void {
        if (this.checkInterval) {
            clearInterval(this.checkInterval);
            this.checkInterval = null;
            logger.info('BTC price monitor stopped');
        }
    }

    async fetchBtcPrice(): Promise<number | null> {
        const url = `${COINGECKO_URL}?ids=bitcoin&vs_currencies=usd`;
        const response = await axios.get(url, { timeout: 10000 });
        const price = response?.data?.bitcoin?.usd;
        return typeof price === 'number' && Number.isFinite(price) ? price : null;
    }

    async checkPrice(): Promise<void> {
        if (!this.sock) return;

        const targets = this.getBtcTargets();
        if (targets.length === 0) return;

        let price: number | null = null;
        try {
            price = await this.fetchBtcPrice();
        } catch (error: any) {
            logger.warn('Failed to fetch BTC price for notif:', error.message);
            return;
        }

        if (price === null) {
            logger.warn('BTC price response invalid, skipping notif check');
            return;
        }

        this.lastPrice = price;

        // Baseline belum ada: tetapkan diam-diam tanpa notif.
        if (this.baselinePrice === null) {
            this.baselinePrice = price;
            this.saveState();
            logger.info(`BTC baseline ditetapkan: $${price}`);
            return;
        }

        const changePercent = ((price - this.baselinePrice) / this.baselinePrice) * 100;
        if (Math.abs(changePercent) < this.thresholdPercent) return;

        const message = this.formatMessage(price, changePercent);
        await this.sendToTargets(message, targets);

        this.baselinePrice = price;
        this.saveState();
        logger.success(`BTC alert dikirim (${changePercent.toFixed(2)}%)`);
    }

    async sendToTargets(message: string, targets: string[]): Promise<void> {
        if (!this.sock) return;

        for (const jid of targets) {
            try {
                await this.sock.sendMessage(jid, { text: message });
            } catch (error: any) {
                logger.warn(`Gagal kirim BTC alert ke ${jid}: ${error.message}`);
            }
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
    }

    /**
     * Format pesan tanpa emoji agar seragam untuk pribadi dan grup.
     */
    formatMessage(price: number, changePercent: number): string {
        const direction = changePercent >= 0 ? 'naik' : 'turun';
        const sign = changePercent >= 0 ? '+' : '-';
        const absPercent = Math.abs(changePercent).toFixed(2);
        const priceText = new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            maximumFractionDigits: 2
        }).format(price);

        return [
            'BTC PRICE ALERT',
            `Harga      : ${priceText}`,
            `Perubahan  : ${sign}${absPercent}% (${direction})`,
            `Waktu      : ${this.formatWib()}`
        ].join('\n');
    }

    formatWib(): string {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Jakarta',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).formatToParts(new Date());
        const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
        return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')} WIB`;
    }
}

export default new PriceMonitor();
