import type { PendingAction } from '../types';

/**
 * Penyimpanan sementara untuk alur saran command:
 * - menunggu konfirmasi "ya"
 * - memilih salah satu opsi (1/2/...)
 * - menunggu argumen (teks/link/tempat)
 * - menunggu media (gambar/video)
 *
 * Disimpan in-memory, per kombinasi chat + pengirim, dengan TTL.
 * Hanya pengirim yang sama di chat yang sama yang boleh melanjutkan.
 */

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 menit

type PendingRecord = PendingAction & {
    chatId: string;
    senderId: string;
    createdAt: number;
    expiresAt: number;
};

class PendingActions {
    ttlMs: number;
    store: Map<string, PendingRecord>;

    constructor(ttlMs = DEFAULT_TTL_MS) {
        this.ttlMs = ttlMs;
        this.store = new Map();
    }

    key(chatId: string, senderId: string): string {
        return `${chatId || '-'}::${senderId || '-'}`;
    }

    set(chatId: string, senderId: string, action: PendingAction): PendingRecord {
        const now = Date.now();
        const record: PendingRecord = {
            ...action,
            chatId,
            senderId,
            createdAt: now,
            expiresAt: now + this.ttlMs
        };

        this.store.set(this.key(chatId, senderId), record);
        this.sweep();
        return record;
    }

    get(chatId: string, senderId: string): PendingRecord | null {
        const key = this.key(chatId, senderId);
        const action = this.store.get(key);

        if (!action) return null;

        if (action.expiresAt <= Date.now()) {
            this.store.delete(key);
            return null;
        }

        return action;
    }

    clear(chatId: string, senderId: string): void {
        this.store.delete(this.key(chatId, senderId));
    }

    sweep(): void {
        const now = Date.now();
        for (const [key, action] of this.store.entries()) {
            if (action.expiresAt <= now) this.store.delete(key);
        }
    }

    size(): number {
        this.sweep();
        return this.store.size;
    }
}

export default new PendingActions();
export { PendingActions };
