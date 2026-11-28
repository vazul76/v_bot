import type { Msg, Sock, CommandDefinition } from '../types';
import { downloadMediaMessage, normalizeMessageContent } from '@whiskeysockets/baileys';
import { Sticker, StickerTypes } from 'wa-sticker-formatter';
import Canvas from 'canvas';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { execFile } from 'child_process';
import { promisify } from 'util';
import logger from '../utils/logger';
import helpers from '../utils/helpers';

// Register font for consistent cross-platform rendering (Arch vs Armbian)
const fontPath = '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf';
if (fs.existsSync(fontPath)) {
    Canvas.registerFont(fontPath, { family: 'CustomNoto' });
}

class StickerCommand {    authorName: any;
    commands: CommandDefinition[];
    packName: any;
    tempDir: any;

    constructor() {
        this.packName = 'V-Bot';
        this.authorName = 'by vazul';
        this.tempDir = path.join(__dirname, '../../temp');

        this.commands = [
            { name: 's', method: 'createSticker', description: 'Gambar/Video → Sticker' },
            { name: 'stext', method: 'createStickerWithText', description: 'Gambar → Sticker + Teks' },
            { name: 'toimg', method: 'convertStickerToImage', description: 'Sticker → Gambar/Video' }
        ];

        if (!fs.existsSync(this.tempDir)) {
            fs.mkdirSync(this.tempDir, { recursive: true });
        }
    }

    async createSticker(msg: Msg, sock: Sock) {
        try {
            logger.info('Memproses command /s');
            await helpers.reactCommandReceived(sock, msg);

            const media = await this.getMediaFromMessage(msg, sock);

            if (!media) {
                logger.warn('Tidak ada media ditemukan');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Kirim gambar/video atau reply gambar/video dengan command /s.\n\nSupport:\n• Gambar → Static sticker\n• Video → Animated sticker');
            }

            logger.info('Media ditemukan');

            const messageType = this.getMediaType(msg);
            const isVideo = messageType === 'video';

            await helpers.reactProcessing(sock, msg);

            logger.info('Membuat sticker dengan wa-sticker-formatter...');
            const sticker = new Sticker(media, {
                pack: this.packName,
                author: this.authorName,
                type: StickerTypes.FULL,
                quality: 50,
                animated: isVideo
            } as any);

            logger.info('Convert ke buffer WebP...');
            const stickerBuffer = await sticker.toBuffer();

            logger.info('Mengirim sebagai sticker...');

            // Reply ke user
            await helpers.replyStickerWithTyping(sock, msg, stickerBuffer, 1500);

            await helpers.reactSuccess(sock, msg);
            logger.success(`${isVideo ? 'Animated sticker' : 'Sticker'} berhasil dikirim!`);

        } catch (error: any) {
            logger.error('Error creating sticker:', error.message);
            logger.error('Stack trace:', error.stack);

            await helpers.reactError(sock, msg);
            await helpers.replyWithTyping(sock, msg, 'Gagal membuat sticker.\n\nTips:\n• Pastikan file valid\n• Video max 10 detik\n• Ukuran file jangan terlalu besar');
        }
    }

    async createStickerWithText(msg: any, sock: any, fullCommand: any) {
        try {
            logger.info('Memproses command /stext');
            await helpers.reactCommandReceived(sock, msg);

            // Extract text after the command
            const commandMatch = fullCommand.match(/^\S+\s+(.+)/s);
            let text = commandMatch ? commandMatch[1].trim() : '';
            logger.info(`Teks yang diambil: "${text}"`);

            if (!text) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Format: /stext teks yang ingin ditambahkan\n\nContoh: /stext Hello World`);
            }

            // Character limit for single line
            if (text.length > 40) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Karakter terlalu panjang. Maksimal 40 karakter agar teks tetap terbaca.');
            }

            const media = await this.getMediaFromMessage(msg, sock);

            if (!media) {
                logger.warn('Tidak ada media ditemukan');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Kirim gambar atau reply gambar dengan command /stext.\n\nText overlay hanya support untuk gambar.');
            }

            const messageType = this.getMediaType(msg);

            await helpers.reactProcessing(sock, msg);

            if (messageType === 'video') {
                logger.info('Menambahkan teks ke video (animated)...');
                const videoWithText = await this.addTextToVideo(media, text);

                logger.info('Membuat animated sticker...');
                const animSticker = new Sticker(videoWithText, {
                    pack: this.packName,
                    author: this.authorName,
                    type: StickerTypes.FULL,
                    quality: 50,
                    animated: true
                } as any);

                const animWebp = await animSticker.toBuffer();
                await helpers.replyStickerWithTyping(sock, msg, animWebp, 1500);
                await helpers.reactSuccess(sock, msg);
                logger.success('Animated sticker dengan teks berhasil dikirim!');
                return;
            }

            logger.info('Menambahkan teks ke gambar...');
            const imageBuffer = await this.addTextToImage(media, text);

            logger.info('Membuat sticker...');
            const sticker = new Sticker(imageBuffer, {
                pack: this.packName,
                author: this.authorName,
                type: StickerTypes.FULL,
                quality: 50
            });

            logger.info('Convert ke buffer WebP...');
            const webpBuffer = await sticker.toBuffer();

            logger.info('Mengirim sebagai sticker...');

            // Reply ke user
            await helpers.replyStickerWithTyping(sock, msg, webpBuffer, 1500);

            await helpers.reactSuccess(sock, msg);
            logger.success('Sticker dengan teks berhasil dikirim!');

        } catch (error: any) {
            logger.error('Error creating sticker with text:', error.message);
            logger.error('Stack trace:', error.stack);

            await helpers.reactError(sock, msg);
            await helpers.replyWithTyping(sock, msg, 'Gagal membuat sticker dengan teks.');
        }
    }

    async convertStickerToImage(msg: Msg, sock: Sock) {
        try {
            logger.info('Memproses command /toimg');
            await helpers.reactCommandReceived(sock, msg);

            const quoted = await helpers.getQuotedMessage(msg);

            if (!quoted || !quoted.message?.stickerMessage) {
                logger.warn('Tidak ada sticker di quoted message');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Reply sticker dengan command /toimg untuk mengubah sticker menjadi gambar.');
            }

            logger.info('Sticker ditemukan, downloading...');

            await helpers.reactProcessing(sock, msg);

            const buffer = await downloadMediaMessage(
                { key: msg.key, message: { ...quoted.message } },
                'buffer',
                {}
            );

            if (!buffer) {
                throw new Error('Gagal download sticker');
            }

            logger.info('Sticker downloaded');

            const isAnimated = await this.isAnimatedSticker(buffer);

            if (isAnimated) {
                logger.info('Sending animated sticker as webp...');

                // Reply ke user
                await helpers.replyDocumentWithTyping(sock, msg, buffer, 'sticker-animated.webp', 'image/webp', '', 1500);

            } else {
                logger.info('Converting to PNG...');
                const pngBuffer = await sharp(buffer)
                    .trim({
                        background: { r: 255, g: 255, b: 255, alpha: 0 },
                        threshold: 10
                    })
                    .png()
                    .toBuffer();

                logger.info('Mengirim sebagai gambar...');

                // Reply ke user
                await helpers.replyImageWithTyping(sock, msg, pngBuffer, 'NYOHH', 1500);
            }

            await helpers.reactSuccess(sock, msg);
            logger.success('Sticker berhasil diubah!');

        } catch (error: any) {
            logger.error('Error converting sticker:', error.message);
            logger.error('Stack trace:', error.stack);

            await helpers.reactError(sock, msg);
            await helpers.replyWithTyping(sock, msg, 'Gagal mengubah sticker.');
        }
    }

    async getMediaFromMessage(msg: Msg, sock: Sock) {
        try {
            const message = msg.message;

            if (message?.imageMessage || message?.videoMessage) {
                logger.info('Downloading media from message...');
                return await downloadMediaMessage(msg, 'buffer', {});
            }

            const quoted = await helpers.getQuotedMessage(msg);
            if (quoted && (quoted.message?.imageMessage || quoted.message?.videoMessage)) {
                logger.info('Downloading media from quoted message...');
                return await downloadMediaMessage(
                    { key: msg.key, message: { ...quoted.message } },
                    'buffer',
                    {}
                );
            }

            return null;

        } catch (error: any) {
            logger.error('Error getting media:', error);
            return null;
        }
    }

    getMediaType(msg: any) {
        const message = normalizeMessageContent(msg.message);

        if (message?.imageMessage) return 'image';
        if (message?.videoMessage) return 'video';

        const quotedRaw = message?.extendedTextMessage?.contextInfo?.quotedMessage;
        const quoted = normalizeMessageContent(quotedRaw);
        if (quoted?.imageMessage) return 'image';
        if (quoted?.videoMessage) return 'video';

        return 'unknown';
    }

    async isAnimatedSticker(buffer: any) {
        try {
            const header = buffer.toString('hex', 0, 20);
            return header.includes('414e494d');
        } catch (error: any) {
            logger.warn('Error checking if animated:', error.message);
            return false;
        }
    }

    async addTextToImage(imageData: any, text: any) {
        const image = await Canvas.loadImage(imageData);

        const canvasSize = 512;
        const canvas = Canvas.createCanvas(canvasSize, canvasSize);
        const ctx = canvas.getContext('2d');

        // Draw original image scaled to fit
        ctx.clearRect(0, 0, canvasSize, canvasSize);
        const scale = Math.min(canvasSize / image.width, canvasSize / image.height);
        const scaledWidth = image.width * scale;
        const scaledHeight = image.height * scale;
        const imageX = (canvasSize - scaledWidth) / 2;
        const imageY = (canvasSize - scaledHeight) / 2;

        ctx.drawImage(image, imageX, imageY, scaledWidth, scaledHeight);

        // Dynamic Font Scaling (Single Line)
        const maxLineWidth = canvasSize * 0.95; // Use full 512px canvas width
        let fontSize = 65; // Starting font size
        const minFontSize = 18;

        // Use custom registered font if available, fallback to system fonts
        const fontStack = '"CustomNoto", "JetBrainsMono Nerd Font", "Noto Sans", Arial, sans-serif';
        ctx.font = `bold ${fontSize}px ${fontStack}`;

        // Decrease font size until text fits canvas width or hits min size
        while (ctx.measureText(text).width > maxLineWidth && fontSize > minFontSize) {
            fontSize -= 2;
            ctx.font = `bold ${fontSize}px ${fontStack}`;
        }

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Position slightly above the bottom of the image, or absolute bottom if image ends high
        const bottomEdge = Math.min(canvasSize, imageY + scaledHeight);
        const y = Math.min(canvasSize - 20, bottomEdge - (fontSize * 0.5) - 5);

        // Draw Stroke (Thicker for better visibility without background)
        ctx.strokeStyle = 'transparent'; // No background, rely on stroke for contrast
        ctx.lineWidth = Math.max(fontSize / 6, 4);
        ctx.lineJoin = 'round';
        ctx.strokeText(text, canvasSize / 2, y);

        // Fill
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(text, canvasSize / 2, y);

        return canvas.toBuffer('image/png');
    }

    async addTextToVideo(videoBuffer: any, text: any) {
        const execFilePromise = promisify(execFile);

        const id = Date.now();
        const inputPath = path.join(this.tempDir, `stext_in_${id}.mp4`);
        const outputPath = path.join(this.tempDir, `stext_out_${id}.webm`);
        const textFilePath = path.join(this.tempDir, `stext_txt_${id}.txt`);

        fs.writeFileSync(inputPath, videoBuffer);
        fs.writeFileSync(textFilePath, text, 'utf8');

        const fontAvailable = fs.existsSync(fontPath);
        // Scale ke 512x512 dengan padding transparan (yuva420p), lalu overlay teks
        // format=yuva420p harus sebelum pad agar alpha tersedia
        const scaleFilter = 'scale=512:512:force_original_aspect_ratio=decrease,format=yuva420p,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000';
        let drawtext = `drawtext=textfile=${textFilePath}:fontcolor=white:fontsize=h/9:borderw=5:bordercolor=black:x=(w-text_w)/2:y=h-text_h-h*0.05`;
        if (fontAvailable) drawtext += `:fontfile=${fontPath}`;

        try {
            await execFilePromise('/usr/bin/ffmpeg', [
                '-i', inputPath,
                '-vf', `${scaleFilter},${drawtext}`,
                '-an',
                '-c:v', 'libvpx-vp9',
                '-pix_fmt', 'yuva420p',
                '-auto-alt-ref', '0',
                '-crf', '30',
                '-b:v', '0',
                '-y',
                outputPath
            ], { timeout: 60000 });

            return fs.readFileSync(outputPath);
        } finally {
            for (const f of [inputPath, outputPath, textFilePath]) {
                try { fs.unlinkSync(f); } catch {}
            }
        }
    }

    calculateFontSize(text: any) {
        // Obsolete but kept for compatibility
        return 30;
    }
}

export default new StickerCommand();
