import type { Msg, Sock, CommandDefinition } from '../types';
import { downloadMediaMessage, normalizeMessageContent } from '@whiskeysockets/baileys';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import logger from '../utils/logger';
import helpers from '../utils/helpers';

const execFilePromise = promisify(execFile);

class ToMp3Command {
    commands: CommandDefinition[];
    tempDir: string;
    maxInputSize: number;
    maxAudioSize: number;

    constructor() {
        this.tempDir = path.join(__dirname, '../../temp');
        this.maxInputSize = 25 * 1024 * 1024;
        this.maxAudioSize = 25 * 1024 * 1024;

        this.commands = [
            { name: 'tomp3', method: 'convertToMp3', description: 'Video → MP3' }
        ];

        if (!fs.existsSync(this.tempDir)) {
            fs.mkdirSync(this.tempDir, { recursive: true });
        }
    }

    /**
     * Buka wrapper pesan (ephemeral/view once/caption wrapper).
     * Baileys `normalizeMessageContent` belum membuka
     * `videoWithCaptionMessage` / `imageWithCaptionMessage`, jadi perlu manual.
     */
    unwrapMessage(message: any): any {
        let current = message;

        for (let i = 0; i < 6 && current; i++) {
            if (current.ephemeralMessage?.message) {
                current = current.ephemeralMessage.message;
            } else if (current.viewOnceMessage?.message) {
                current = current.viewOnceMessage.message;
            } else if (current.viewOnceMessageV2?.message) {
                current = current.viewOnceMessageV2.message;
            } else if (current.viewOnceMessageV2Extension?.message) {
                current = current.viewOnceMessageV2Extension.message;
            } else if (current.documentWithCaptionMessage?.message) {
                current = current.documentWithCaptionMessage.message;
            } else if (current.imageWithCaptionMessage?.message) {
                current = current.imageWithCaptionMessage.message;
            } else if (current.videoWithCaptionMessage?.message) {
                current = current.videoWithCaptionMessage.message;
            } else if (current.editedMessage?.message) {
                current = current.editedMessage.message;
            } else {
                break;
            }
        }

        return current;
    }

    /**
     * Ambil video dari pesan langsung atau dari pesan yang di-reply.
     */
    async getVideoSource(msg: Msg): Promise<{ video: any; message: any } | null> {
        const direct = normalizeMessageContent(this.unwrapMessage(msg.message)) as any;
        if (direct?.videoMessage) {
            return { video: direct.videoMessage, message: direct };
        }

        const quoted = await helpers.getQuotedMessage(msg);
        const quotedContent = normalizeMessageContent(this.unwrapMessage(quoted?.message)) as any;
        if (quotedContent?.videoMessage) {
            return { video: quotedContent.videoMessage, message: quotedContent };
        }

        return null;
    }

    /**
     * fileLength dari Baileys bisa berupa number atau protobuf Long.
     */
    getFileLength(video: any): number | null {
        const raw = video?.fileLength;
        if (raw === null || raw === undefined) return null;

        let value: number;
        if (typeof raw === 'number') {
            value = raw;
        } else if (typeof raw?.toNumber === 'function') {
            value = raw.toNumber();
        } else {
            value = Number(raw);
        }

        return Number.isFinite(value) && value > 0 ? value : null;
    }

    formatSize(bytes: number): string {
        return `${(bytes / 1024 / 1024).toFixed(2)}MB`;
    }

    formatLimit(bytes: number): string {
        return `${Math.round(bytes / 1024 / 1024)}MB`;
    }

    usageText(): string {
        return [
            'Format: /tomp3',
            '',
            'Cara pakai:',
            '• Kirim video dengan caption /tomp3',
            '• Atau reply video dengan /tomp3',
            '',
            'Hasil dikirim sebagai dokumen audio MP3.',
            `Limit: ${this.formatLimit(this.maxInputSize)}.`
        ].join('\n');
    }

    /**
     * Konversi buffer video menjadi buffer MP3 via ffmpeg.
     * Melempar error dengan `code = 'NO_AUDIO'` bila video tidak punya audio.
     */
    async convertVideoBufferToMp3(videoBuffer: Buffer): Promise<Buffer> {
        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const inputPath = path.join(this.tempDir, `tomp3_in_${id}`);
        const outputPath = path.join(this.tempDir, `tomp3_out_${id}.mp3`);

        try {
            fs.writeFileSync(inputPath, videoBuffer);

            logger.info(`Mengonversi video ke MP3 (${this.formatSize(videoBuffer.length)})...`);

            try {
                await execFilePromise('/usr/bin/ffmpeg', [
                    '-hide_banner',
                    '-loglevel', 'error',
                    '-nostdin',
                    '-i', inputPath,
                    '-vn',
                    '-map', '0:a:0',
                    '-c:a', 'libmp3lame',
                    '-q:a', '2',
                    '-y',
                    outputPath
                ], { timeout: 120000 });
            } catch (ffmpegError: any) {
                const stderr = String(ffmpegError?.stderr || '');
                if (/matches no streams|does not contain any stream|no audio/i.test(stderr)) {
                    const noAudio: any = new Error('Video tidak memiliki audio');
                    noAudio.code = 'NO_AUDIO';
                    throw noAudio;
                }
                throw ffmpegError;
            }

            if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
                const noAudio: any = new Error('Video tidak memiliki audio');
                noAudio.code = 'NO_AUDIO';
                throw noAudio;
            }

            const audioBuffer = fs.readFileSync(outputPath);
            logger.info(`MP3 hasil konversi: ${this.formatSize(audioBuffer.length)}`);
            return audioBuffer;
        } finally {
            for (const file of [inputPath, outputPath]) {
                if (fs.existsSync(file)) {
                    try {
                        fs.unlinkSync(file);
                    } catch (cleanupError: any) {
                        logger.warn('Gagal hapus file temp /tomp3:', cleanupError.message);
                    }
                }
            }
        }
    }

    async convertToMp3(msg: Msg, sock: Sock) {
        try {
            logger.info('Memproses command /tomp3');
            await helpers.reactCommandReceived(sock, msg);

            const source = await this.getVideoSource(msg);

            if (!source) {
                logger.warn('Tidak ada video pada pesan /tomp3');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, this.usageText());
            }

            const declaredSize = this.getFileLength(source.video);
            if (declaredSize && declaredSize > this.maxInputSize) {
                logger.warn(`Video /tomp3 terlalu besar: ${this.formatSize(declaredSize)}`);
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    `Video terlalu besar (${this.formatSize(declaredSize)}).\n\nLimit video: ${this.formatLimit(this.maxInputSize)}.\n\nCoba video yang lebih pendek atau kompres dulu.`
                );
            }

            await helpers.reactProcessing(sock, msg);

            logger.info('Mengunduh video untuk /tomp3...');
            const videoBuffer = await downloadMediaMessage(
                { key: msg.key, message: source.message } as any,
                'buffer',
                {}
            );

            if (!videoBuffer || !videoBuffer.length) {
                throw new Error('Gagal mengunduh video');
            }

            if (videoBuffer.length > this.maxInputSize) {
                const size = this.formatSize(videoBuffer.length);
                logger.warn(`Video /tomp3 terlalu besar setelah download: ${size}`);
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    `Video terlalu besar (${size}).\n\nLimit video: ${this.formatLimit(this.maxInputSize)}.\n\nCoba video yang lebih pendek atau kompres dulu.`
                );
            }

            let audioBuffer: Buffer;
            try {
                audioBuffer = await this.convertVideoBufferToMp3(videoBuffer);
            } catch (conversionError: any) {
                if (conversionError?.code === 'NO_AUDIO') {
                    logger.warn('Video /tomp3 tidak memiliki audio');
                    await helpers.reactError(sock, msg);
                    return helpers.replyWithTyping(
                        sock,
                        msg,
                        'Video tidak memiliki audio, jadi tidak bisa dijadikan MP3.'
                    );
                }
                throw conversionError;
            }

            if (audioBuffer.length > this.maxAudioSize) {
                logger.warn('Audio hasil /tomp3 terlalu besar');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    `Audio terlalu besar (${this.formatSize(audioBuffer.length)}).\n\nLimit: ${this.formatLimit(this.maxAudioSize)} untuk audio.\n\nCoba video yang lebih pendek.`
                );
            }

            const fileName = `tomp3-${Date.now()}.mp3`;

            logger.info(`Mengirim audio sebagai dokumen: ${fileName}`);
            await helpers.replyDocumentWithTyping(sock, msg, audioBuffer, fileName, 'audio/mpeg', '', 1500);
            await helpers.reactSuccess(sock, msg);

            logger.success('Audio hasil /tomp3 berhasil dikirim');
        } catch (error: any) {
            logger.error('Error /tomp3:', error.message);

            await helpers.reactError(sock, msg);

            if (error?.code === 'ENOENT') {
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    'ffmpeg tidak ditemukan di server. Fitur /tomp3 membutuhkan ffmpeg.'
                );
            }

            return helpers.replyWithTyping(
                sock,
                msg,
                'Gagal mengubah video menjadi MP3.\n\nPastikan video valid dan memiliki audio.'
            );
        }
    }
}

export default new ToMp3Command();
