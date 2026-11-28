import type { Msg, Sock, CommandDefinition } from '../types';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import ytdlpExec from 'yt-dlp-exec';
import logger from '../utils/logger';
import helpers from '../utils/helpers';

class TikTokDownloader {    commands: CommandDefinition[];
    maxItems: any;
    maxMediaSize: any;
    tempDir: any;

    constructor() {
        this.tempDir = path.join(__dirname, '../../temp');
        this.maxMediaSize = 100 * 1024 * 1024; // 100MB
        this.maxItems = 10;

        this.commands = [
            { name: 'tiktok', method: 'downloadMedia', description: 'TikTok Video' },
            { name: 'tt', method: 'downloadMedia', description: 'TikTok Video (Alias)' }
        ];

        if (!fs.existsSync(this.tempDir)) {
            fs.mkdirSync(this.tempDir, { recursive: true });
        }
    }

    getYtDlpCommonOptions() {
        return {
            noPlaylist: true,
            noWarnings: true,
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            referer: 'https://www.tiktok.com/'
        };
    }

    async downloadMedia(msg: Msg, sock: Sock, messageBody: string) {
        let tempFiles: any[] = [];

        try {
            logger.info('Memproses command /tiktok');
            await helpers.reactCommandReceived(sock, msg);

            const url = await this.extractURL(messageBody, msg);

            if (!url) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Format: /tiktok [link] atau /tt [link]\n\nContoh:\n/tt https://vt.tiktok.com/xxxxx');
            }

            if (!this.isValidTikTokURL(url)) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Link TikTok tidak valid.');
            }

            if (this.isPhotoPost(url)) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Post foto/slideshow TikTok belum didukung.\n\nSaat ini hanya video TikTok yang bisa diunduh.');
            }

            const targetUrl = this.normalizeUrl(url);
            logger.info(`Downloading from: ${targetUrl}`);
            await helpers.reactProcessing(sock, msg);

            const timestamp = Date.now();
            const outputTemplate = path.join(this.tempDir, `tiktok_${timestamp}_%(autonumber)03d.%(ext)s`);

            const options: any = {
                ...this.getYtDlpCommonOptions(),
                format: 'best[ext=mp4]/best',
                output: outputTemplate
            };

            const cookies = process.env.TT_COOKIES;
            if (cookies && fs.existsSync(cookies)) {
                options.cookies = cookies;
            }

            try {
                await ytdlpExec(targetUrl, options);
            } catch (dlError: any) {
                logger.warn('yt-dlp error:', dlError.message);
            }

            tempFiles = fs.readdirSync(this.tempDir)
                .filter((f: any) => f.startsWith(`tiktok_${timestamp}`))
                .sort()
                .map((f: any) => path.join(this.tempDir, f));

            if (tempFiles.length === 0) {
                throw new Error('File download gagal');
            }

            const sent = await this.sendDownloadedFiles(sock, msg, tempFiles);

            if (sent === 0) {
                throw new Error('Semua media gagal dikirim');
            }

            await helpers.reactSuccess(sock, msg);
            logger.success(`${sent} media berhasil dikirim!`);

        } catch (error: any) {
            logger.error('Error:', error.message);
            await helpers.reactError(sock, msg);
            await helpers.replyWithTyping(sock, msg, 'Gagal mendownload dari TikTok.\n\nPastikan link valid, video publik, dan belum dihapus.');
        } finally {
            this.cleanupTempFiles(tempFiles);
        }
    }

    async extractURL(messageBody: any, msg: any) {
        const text = messageBody.replace(/^[\.\/](tiktok|tt)\s+/i, '').trim();
        const urlRegex = /(https?:\/\/)?((?:www|m|vm|vt)\.)?tiktok\.com\/[^\s]+/gi;
        let matches = text.match(urlRegex);

        if (matches) return this.cleanUrl(matches[0]);

        const quoted = await helpers.getQuotedMessage(msg);
        if (quoted) {
            const quotedText = this.getTextFromMessage(quoted.message);
            matches = quotedText?.match(urlRegex);
            if (matches) {
                logger.info('URL found in quoted');
                return this.cleanUrl(matches[0]);
            }
        }

        return null;
    }

    cleanUrl(url: any) {
        return (url || '').replace(/[)\].,;:!?'"]+$/, '');
    }

    getTextFromMessage(message: any) {
        if (message?.conversation) return message.conversation;
        if (message?.extendedTextMessage?.text) return message.extendedTextMessage.text;
        return '';
    }

    isValidTikTokURL(url: any) {
        const regex = /^(https?:\/\/)?((?:www|m|vm|vt)\.)?tiktok\.com\/.+/i;
        return regex.test(url);
    }

    isPhotoPost(url: any) {
        return /\/@[^/?#]+\/photo\/\d+/i.test(url);
    }

    normalizeUrl(url: any) {
        let normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;

        // yt-dlp hanya mengenali www.tiktok.com / vt / vm / t, bukan m.tiktok.com.
        normalized = normalized.replace(/^https?:\/\/m\.tiktok\.com/i, 'https://www.tiktok.com');

        return normalized;
    }

    async sendDownloadedFiles(sock: Sock, msg: Msg, files: any) {
        let sent = 0;

        for (const file of files.slice(0, this.maxItems)) {
            try {
                const stats = fs.statSync(file);
                if (stats.size > this.maxMediaSize) {
                    logger.warn(`Media terlalu besar (${(stats.size / 1024 / 1024).toFixed(2)}MB), dilewati`);
                    continue;
                }

                const buffer = fs.readFileSync(file);
                const ext = path.extname(file).toLowerCase();

                if (['.mp4', '.webm', '.mov'].includes(ext)) {
                    await helpers.replyVideoWithTyping(sock, msg, buffer, '', 500);
                } else if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
                    const meta = await sharp(buffer).metadata();
                    const imageBuffer = meta.format === 'jpeg'
                        ? buffer
                        : await sharp(buffer).jpeg({ quality: 92 }).toBuffer();
                    await helpers.replyImageWithTyping(sock, msg, imageBuffer, '', 500);
                } else {
                    continue;
                }

                sent++;
            } catch (fileError: any) {
                logger.warn('Gagal mengirim file:', fileError.message);
            }
        }

        return sent;
    }

    cleanupTempFiles(files: any) {
        files.forEach((file: any) => {
            if (file && fs.existsSync(file)) {
                try {
                    fs.unlinkSync(file);
                } catch (error: any) {
                    // Ignore
                }
            }
        });
    }
}

export default new TikTokDownloader();
