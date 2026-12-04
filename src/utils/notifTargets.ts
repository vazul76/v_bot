import fs from 'fs';
import path from 'path';
import logger from './logger';

export type NotifFeature = 'btc' | 'matkul';

const FEATURES: NotifFeature[] = ['btc', 'matkul'];

type TargetState = Record<NotifFeature, string[]>;

export interface TargetResult {
    ok: boolean;
    added?: boolean;
    removed?: boolean;
    error?: string;
}

function emptyState(): TargetState {
    return { btc: [], matkul: [] };
}

/**
 * Penyimpanan target notifikasi per fitur (btc, matkul) dengan list terpisah.
 *
 * File `data/notif_targets.json` dibuat otomatis (kosong) bila belum ada,
 * sama seperti `data/matkul.json`. File ini masuk `.gitignore` sehingga data
 * runtime tidak ikut ter-commit.
 *
 * Operasi tulis mengembalikan status `ok`. Bila gagal menulis, perubahan
 * di memori di-rollback dan command wajib menampilkan error ke WhatsApp
 * (jangan silent / jangan bilang berhasil padahal tidak tersimpan).
 */
class NotifTargets {
    dataDir: string;
    stateFile: string;
    state: TargetState;

    constructor() {
        this.dataDir = path.join(__dirname, '../../data');
        this.stateFile = path.join(this.dataDir, 'notif_targets.json');
        this.state = emptyState();
        this.loadState();
    }

    isFeature(value: any): value is NotifFeature {
        return FEATURES.includes(String(value) as NotifFeature);
    }

    ensureFile(): boolean {
        try {
            if (!fs.existsSync(this.dataDir)) {
                fs.mkdirSync(this.dataDir, { recursive: true });
            }
            if (!fs.existsSync(this.stateFile)) {
                fs.writeFileSync(this.stateFile, JSON.stringify(emptyState(), null, 2), 'utf8');
                logger.info('Created notif target database (data/notif_targets.json)');
            }
            return true;
        } catch (error: any) {
            logger.error('Failed to ensure notif target database:', error.message);
            return false;
        }
    }

    loadState(): void {
        if (!this.ensureFile()) {
            this.state = emptyState();
            return;
        }

        try {
            const raw = fs.readFileSync(this.stateFile, 'utf8');
            const data = raw ? JSON.parse(raw) : {};
            this.state = emptyState();

            for (const feature of FEATURES) {
                if (Array.isArray(data?.[feature])) {
                    this.state[feature] = data[feature].filter((jid: any) => typeof jid === 'string');
                }
            }

            logger.info(`Loaded notif targets (btc: ${this.state.btc.length}, matkul: ${this.state.matkul.length})`);
        } catch (error: any) {
            logger.warn('Failed to load notif targets, resetting to empty:', error.message);
            this.state = emptyState();
            this.saveState();
        }
    }

    saveState(): boolean {
        const tempFile = `${this.stateFile}.tmp`;
        try {
            if (!fs.existsSync(this.dataDir)) {
                fs.mkdirSync(this.dataDir, { recursive: true });
            }
            fs.writeFileSync(tempFile, JSON.stringify(this.state, null, 2), 'utf8');
            fs.renameSync(tempFile, this.stateFile);
            return true;
        } catch (error: any) {
            logger.error('Failed to save notif target database:', error.message);
            try {
                if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
            } catch (_) {
                // abaikan
            }
            return false;
        }
    }

    /**
     * Normalisasi input target menjadi JID WhatsApp.
     * - "62812..."                 -> "62812...@s.whatsapp.net"
     * - "62812...@s.whatsapp.net"  -> dibiarkan
     * - "1203...@g.us"             -> JID grup, dibiarkan
     * Return null bila tidak valid.
     */
    normalizeTarget(raw: any): string | null {
        const value = String(raw ?? '').trim();
        if (!value) return null;

        if (value.endsWith('@g.us')) {
            return /^\d[\d-]*@g\.us$/.test(value) ? value : null;
        }

        if (value.endsWith('@s.whatsapp.net')) {
            const num = value.replace(/@s\.whatsapp\.net$/i, '').replace(/\D/g, '');
            return /^\d{6,16}$/.test(num) ? `${num}@s.whatsapp.net` : null;
        }

        // Nomor polos (boleh pakai +, spasi, strip)
        const digits = value.replace(/[^\d]/g, '');
        return /^\d{6,16}$/.test(digits) ? `${digits}@s.whatsapp.net` : null;
    }

    isGroupTarget(jid: string): boolean {
        return typeof jid === 'string' && jid.endsWith('@g.us');
    }

    getTargets(feature: string): string[] {
        if (!this.isFeature(feature)) return [];
        return [...this.state[feature]];
    }

    hasTarget(feature: string, jid: string): boolean {
        if (!this.isFeature(feature)) return false;
        return this.state[feature].includes(jid);
    }

    addTarget(feature: string, jid: string): TargetResult {
        if (!this.isFeature(feature)) {
            return { ok: false, added: false, error: 'fitur tidak dikenal' };
        }
        if (!jid) {
            return { ok: false, added: false, error: 'target kosong' };
        }
        if (this.state[feature].includes(jid)) {
            return { ok: true, added: false };
        }

        this.state[feature].push(jid);
        if (!this.saveState()) {
            // Rollback agar state memori sama dengan file di disk.
            this.state[feature] = this.state[feature].filter((target) => target !== jid);
            return { ok: false, added: false, error: 'gagal menulis data/notif_targets.json' };
        }

        logger.info(`Notif target ${feature} ditambahkan: ${jid}`);
        return { ok: true, added: true };
    }

    removeTarget(feature: string, jid: string): TargetResult {
        if (!this.isFeature(feature)) {
            return { ok: false, removed: false, error: 'fitur tidak dikenal' };
        }

        const index = this.state[feature].indexOf(jid);
        if (index === -1) {
            return { ok: true, removed: false };
        }

        const [removed] = this.state[feature].splice(index, 1);
        if (!this.saveState()) {
            // Rollback.
            this.state[feature].splice(index, 0, removed);
            return { ok: false, removed: false, error: 'gagal menulis data/notif_targets.json' };
        }

        logger.info(`Notif target ${feature} dihapus: ${jid}`);
        return { ok: true, removed: true };
    }
}

export default new NotifTargets();
