import type { Msg, Sock, CommandDefinition } from '../types';
import logger from '../utils/logger';
import helpers from '../utils/helpers';
import notifTargets from '../utils/notifTargets';
import priceMonitor from '../utils/priceMonitor';

const FEATURE_LABEL: Record<string, string> = {
    btc: 'BTC',
    matkul: 'MATKUL'
};

const FEATURE_LIST = 'btc, matkul';

/**
 * Command admin untuk mengatur target notifikasi (btc & matkul, list terpisah).
 *
 * - /setnotif <btc|matkul> <nomor|id-grup>        : daftarkan target
 * - /removenotif <btc|matkul> <nomor|id-grup>     : hapus target
 * - /notiftarget [btc|matkul]                     : lihat target terdaftar
 * - /notif                                        : help singkat command notif
 *
 * Semua command `public: false` + `adminOnly: true` sehingga hanya muncul di
 * /menu saat admin memakainya di chat pribadi, dan tidak tampil di publik/grup.
 * Semua balasan tanpa emoji agar seragam.
 */
class NotifCommand {
    commands: CommandDefinition[];

    constructor() {
        this.commands = [
            { name: 'setnotif', method: 'executeSet', description: 'Atur target notifikasi (btc/matkul)' },
            { name: 'removenotif', method: 'executeRemove', description: 'Hapus target notifikasi (btc/matkul)' },
            { name: 'notiftarget', method: 'executeList', description: 'Lihat target notifikasi (btc/matkul)' },
            { name: 'notif', method: 'executeHelp', description: 'Bantuan command notifikasi' }
        ];
    }

    isGroupChat(msg: Msg): boolean {
        return (msg?.key?.remoteJid || '').endsWith('@g.us');
    }

    parseTokens(messageBody: string, commandName: string): string[] {
        return String(messageBody || '')
            .replace(new RegExp(`^[./]${commandName}\\s*`, 'i'), '')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
    }

    usageText(): string {
        return [
            'Cara pakai:',
            '/setnotif <btc|matkul> <nomor|id-grup>',
            '/removenotif <btc|matkul> <nomor|id-grup>',
            '/notiftarget [btc|matkul]',
            '/notif',
            '',
            `Fitur: ${FEATURE_LIST}`,
            '',
            'Contoh:',
            '/setnotif btc 6281234567890',
            '/setnotif matkul 1203630xxxxxxxx@g.us',
            '/removenotif btc 6281234567890',
            '/notiftarget btc',
            '',
            'ID grup bisa dilihat dengan /idgrup.'
        ].join('\n');
    }

    helpText(): string {
        return [
            'BANTUAN NOTIFIKASI',
            '',
            `Fitur tersedia: ${FEATURE_LIST}`,
            '',
            '/setnotif <fitur> <nomor | id-grup>',
            '  Daftarkan nomor pribadi atau grup sebagai target notif.',
            '',
            '/removenotif <fitur> <nomor | id-grup>',
            '  Hapus target yang sudah terdaftar.',
            '',
            '/notiftarget [fitur]',
            '  Lihat daftar target. Tanpa fitur = ringkasan semua.',
            '',
            'Keterangan fitur:',
            '  btc    = notifikasi harga BTC saat bergerak minimal $1.000 dari notif terakhir.',
            '  matkul = reminder jadwal matkul (05:00 dan 20:00).',
            '',
            'Catatan:',
            '  - Target btc dan matkul terpisah.',
            '  - ID grup bisa dilihat dengan /idgrup.'
        ].join('\n');
    }

    async executeSet(msg: Msg, sock: Sock, messageBody: string) {
        try {
            if (!await helpers.requireAdmin(sock, msg, '/setnotif')) return;

            const isGroup = this.isGroupChat(msg);
            if (!isGroup) await helpers.reactCommandReceived(sock, msg);

            const tokens = this.parseTokens(messageBody, 'setnotif');
            const feature = (tokens[0] || '').toLowerCase();
            const rawTarget = tokens[1];

            if (!notifTargets.isFeature(feature) || !rawTarget) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, this.usageText(), 800);
            }

            const target = notifTargets.normalizeTarget(rawTarget);
            if (!target) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Target tidak valid: ${rawTarget}\n\n${this.usageText()}`, 800);
            }

            const wasEmpty = notifTargets.getTargets(feature).length === 0;
            const result = notifTargets.addTarget(feature, target);

            if (!result.ok) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    `Gagal menyimpan target ke data/notif_targets.json.\n${result.error || ''}\n\nTarget TIDAK tersimpan, coba lagi.`
                );
            }

            if (!result.added) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Target sudah terdaftar:\n${target}`, 600);
            }

            // Target btc pertama: reset baseline agar tidak ada alert palsu.
            if (feature === 'btc' && wasEmpty) {
                priceMonitor.resetBaseline();
            }

            if (!isGroup) await helpers.reactSuccess(sock, msg);

            const type = notifTargets.isGroupTarget(target) ? 'Grup' : 'Pribadi';
            const lines = [
                `Target ${FEATURE_LABEL[feature]} ditambahkan (${type}):`,
                target,
                ''
            ];

            if (feature === 'btc') {
                lines.push(`Notif dicek tiap ${priceMonitor.intervalMinutes} menit, dikirim saat harga bergerak >= $${priceMonitor.thresholdUsd.toLocaleString('en-US')} dari notif terakhir.`);
            } else {
                lines.push('Reminder matkul dikirim pukul 05:00 dan 20:00 WIB.');
            }

            return helpers.replyWithTyping(sock, msg, lines.join('\n'), 700);
        } catch (error: any) {
            logger.error('Error in /setnotif:', error.message);
            await helpers.reactError(sock, msg);
            return helpers.replyWithTyping(sock, msg, 'Gagal memproses target notifikasi.');
        }
    }

    async executeRemove(msg: Msg, sock: Sock, messageBody: string) {
        try {
            if (!await helpers.requireAdmin(sock, msg, '/removenotif')) return;

            const isGroup = this.isGroupChat(msg);
            if (!isGroup) await helpers.reactCommandReceived(sock, msg);

            const tokens = this.parseTokens(messageBody, 'removenotif');
            const feature = (tokens[0] || '').toLowerCase();
            const rawTarget = tokens[1];

            if (!notifTargets.isFeature(feature) || !rawTarget) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, this.usageText(), 800);
            }

            const target = notifTargets.normalizeTarget(rawTarget);
            if (!target) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Target tidak valid: ${rawTarget}\n\n${this.usageText()}`, 800);
            }

            const result = notifTargets.removeTarget(feature, target);

            if (!result.ok) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    `Gagal menghapus target di data/notif_targets.json.\n${result.error || ''}\n\nTarget TIDAK terhapus, coba lagi.`
                );
            }

            if (!result.removed) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Target tidak terdaftar:\n${target}`, 600);
            }

            if (!isGroup) await helpers.reactSuccess(sock, msg);
            return helpers.replyWithTyping(sock, msg, `Target ${FEATURE_LABEL[feature]} dihapus:\n${target}`, 600);
        } catch (error: any) {
            logger.error('Error in /removenotif:', error.message);
            await helpers.reactError(sock, msg);
            return helpers.replyWithTyping(sock, msg, 'Gagal memproses penghapusan target notifikasi.');
        }
    }

    async buildFeatureList(sock: Sock, feature: string): Promise<string[]> {
        const targets = notifTargets.getTargets(feature);
        const label = FEATURE_LABEL[feature] || feature.toUpperCase();
        const lines: string[] = [`${label} (${targets.length} target)`];

        if (targets.length === 0) {
            lines.push('  belum ada target');
            return lines;
        }

        const personal = targets.filter((jid) => !notifTargets.isGroupTarget(jid));
        const groups = targets.filter((jid) => notifTargets.isGroupTarget(jid));

        if (personal.length) {
            lines.push('  Pribadi:');
            personal.forEach((jid, index) => {
                lines.push(`  ${index + 1}. ${jid.replace(/@s\.whatsapp\.net$/, '')}`);
            });
        }

        if (groups.length) {
            lines.push('  Grup:');
            for (let index = 0; index < groups.length; index++) {
                const jid = groups[index];
                let name = '';
                try {
                    const meta: any = await sock.groupMetadata(jid);
                    name = meta?.subject || '';
                } catch (error: any) {
                    logger.warn(`Gagal ambil metadata grup ${jid}: ${error.message}`);
                }
                lines.push(`  ${index + 1}. ${name ? `${name} - ` : ''}${jid}`);
            }
        }

        return lines;
    }

    async executeList(msg: Msg, sock: Sock, messageBody: string) {
        try {
            if (!await helpers.requireAdmin(sock, msg, '/notiftarget')) return;

            const isGroup = this.isGroupChat(msg);
            if (!isGroup) await helpers.reactCommandReceived(sock, msg);

            const tokens = this.parseTokens(messageBody, 'notiftarget');
            const requested = (tokens[0] || '').toLowerCase();

            if (requested && !notifTargets.isFeature(requested)) {
                if (!isGroup) await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Fitur tidak dikenal: ${requested}\n\n${this.usageText()}`, 700);
            }

            const features = requested ? [requested] : ['btc', 'matkul'];
            const lines: string[] = ['TARGET NOTIFIKASI', ''];

            for (const feature of features) {
                const featureLines = await this.buildFeatureList(sock, feature);
                lines.push(...featureLines, '');
            }

            if (!requested) {
                lines.push(`Ambang BTC: $${priceMonitor.thresholdUsd.toLocaleString('en-US')} | Interval: ${priceMonitor.intervalMinutes} menit`);
            }

            if (!isGroup) await helpers.reactSuccess(sock, msg);
            return helpers.replyWithTyping(sock, msg, lines.join('\n').trimEnd(), 900);
        } catch (error: any) {
            logger.error('Error in /notiftarget:', error.message);
            await helpers.reactError(sock, msg);
            return helpers.replyWithTyping(sock, msg, 'Gagal mengambil daftar target notifikasi.');
        }
    }

    async executeHelp(msg: Msg, sock: Sock) {
        try {
            if (!await helpers.requireAdmin(sock, msg, '/notif')) return;

            const isGroup = this.isGroupChat(msg);
            if (!isGroup) await helpers.reactCommandReceived(sock, msg);

            if (!isGroup) await helpers.reactSuccess(sock, msg);
            return helpers.replyWithTyping(sock, msg, this.helpText(), 800);
        } catch (error: any) {
            logger.error('Error in /notif:', error.message);
            await helpers.reactError(sock, msg);
            return helpers.replyWithTyping(sock, msg, 'Gagal menampilkan bantuan notifikasi.');
        }
    }
}

export default new NotifCommand();
