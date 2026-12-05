import fs from 'fs';
import path from 'path';
import axios from 'axios';
import type { Sock } from '../types';
import logger from './logger';
import notifTargets from './notifTargets';

const COINGECKO_URL = 'https://api.coingecko.com/api/v3/simple/price';
const DEFAULT_THRESHOLD_USD = 1000;
const DEFAULT_INTERVAL_MINUTES = 15;

type PriceState = {
    baselinePrice: number | null;
};

type BtcQuote = {
    usd: number;
    idr: number | null;
};

/**
 * Monitor harga BTC untuk notifikasi harga.
 *
 * - Target diambil dari `data/notif_targets.json` (fitur `btc`).
 * - Polling tiap `PRICE_ALERT_INTERVAL_MINUTES` (default 15 menit).
 * - Notif dikirim bila harga bergerak minimal `PRICE_ALERT_THRESHOLD_USD`
 *   (default 1000 USD) dari harga notif terakhir. Jika belum sampai ambang,
 *   baseline tidak diubah sehingga pengecekan berikutnya tetap dibandingkan
 *   dengan harga notif terakhir.
 * - Harga USD dan Rp diambil sekaligus dari CoinGecko.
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
    thresholdUsd: number;
    intervalMinutes: number;
    legacyTargets: string[] = [];

    constructor() {
        this.dataDir = path.join(__dirname, '../../data');
        this.stateFile = path.join(this.dataDir, 'price_notif.json');
        this.thresholdUsd = this.readNumberEnv('PRICE_ALERT_THRESHOLD_USD', DEFAULT_THRESHOLD_USD);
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

        logger.info(`Starting BTC price monitor (every ${this.intervalMinutes} min, threshold $${this.thresholdUsd})`);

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

    async fetchBtcPrice(): Promise<BtcQuote | null> {
        const url = `${COINGECKO_URL}?ids=bitcoin&vs_currencies=usd,idr`;
        const response = await axios.get(url, { timeout: 10000 });
        const data = response?.data?.bitcoin;
        const usd = data?.usd;

        if (typeof usd !== 'number' || !Number.isFinite(usd)) {
            return null;
        }

        const idr = typeof data?.idr === 'number' && Number.isFinite(data.idr) ? data.idr : null;
        return { usd, idr };
    }

    async checkPrice(): Promise<void> {
        if (!this.sock) return;

        const targets = this.getBtcTargets();
        if (targets.length === 0) return;

        let quote: BtcQuote | null = null;
        try {
            quote = await this.fetchBtcPrice();
        } catch (error: any) {
            logger.warn('Failed to fetch BTC price for notif:', error.message);
            return;
        }

        if (!quote) {
            logger.warn('BTC price response invalid, skipping notif check');
            return;
        }

        const price = quote.usd;
        this.lastPrice = price;

        // Baseline belum ada: tetapkan diam-diam tanpa notif.
        if (this.baselinePrice === null) {
            this.baselinePrice = price;
            this.saveState();
            logger.info(`BTC baseline ditetapkan: $${price}`);
            return;
        }

        const changeUsd = price - this.baselinePrice;
        if (Math.abs(changeUsd) < this.thresholdUsd) return;

        const message = this.formatMessage(price, quote.idr);
        await this.sendToTargets(message, targets);

        this.baselinePrice = price;
        this.saveState();
        logger.success(`BTC alert dikirim (perubahan $${changeUsd.toFixed(2)})`);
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
     * Perubahan harga tidak ditampilkan karena polling tidak realtime.
     */
    formatMessage(priceUsd: number, priceIdr: number | null): string {
        const lines = [
            'BTC PRICE ALERT',
            `Harga      : ${this.formatUsd(priceUsd)}`
        ];

        if (priceIdr !== null) {
            lines.push(`Harga (Rp) : ${this.formatIdr(priceIdr)}`);
        }

        lines.push(`Waktu      : ${this.formatWib()}`);
        return lines.join('\n');
    }

    formatUsd(value: number): string {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            maximumFractionDigits: 2
        }).format(value);
    }

    formatIdr(value: number): string {
        const amount = new Intl.NumberFormat('id-ID', {
            maximumFractionDigits: 0
        }).format(value);
        return `Rp${amount}`;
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
