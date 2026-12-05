import type { Msg, Sock, CommandDefinition } from '../types';
import fs from 'fs';
import path from 'path';
import ytdlpExec from 'yt-dlp-exec';
import logger from '../utils/logger';
import helpers from '../utils/helpers';

class YouTubeDownloader {    commands: CommandDefinition[];
    maxAudioSize: any;
    maxVideoSize: any;
    tempDir: any;

    constructor() {
        this.tempDir = path.join(__dirname, '../../temp');
        this.maxAudioSize = 25 * 1024 * 1024;
        this.maxVideoSize = 100 * 1024 * 1024;

        this.commands = [
            { name: 'ytmp3', method: 'downloadAudio', description: 'YouTube → MP3' },
            { name: 'yt', method: 'downloadVideo', description: 'YouTube → Video' }
        ];

        if (!fs.existsSync(this.tempDir)) {
            fs.mkdirSync(this.tempDir, { recursive: true });
        }
    }

    getYtDlpCommonOptions() {
        const options: any = {
            noPlaylist: true,
            noWarnings: true,
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            referer: 'https://www.youtube.com/',
            extractorArgs: 'youtube:player_client=android,web'
        };

        const cookies = process.env.YT_COOKIES;
        if (cookies && fs.existsSync(cookies)) {
            options.cookies = cookies;
        }

        return options;
    }

    async downloadAudio(msg: Msg, sock: Sock, messageBody: string) {
        let tempFilePath = null;

        try {
            logger.info('Memproses command /ytmp3');
            await helpers.reactCommandReceived(sock, msg);

            const url = await this.extractURL(messageBody, msg);

            if (!url) {
                logger.warn('URL tidak ditemukan');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Format: /ytmp3 [link youtube]\n\nContoh:\n/ytmp3 https://www.youtube.com/watch?v=xxxxx\n\nAtau reply pesan yang ada link YouTube dengan /ytmp3');
            }

            if (!this.isValidYouTubeURL(url)) {
                logger.warn('URL YouTube tidak valid');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Link YouTube tidak valid.\n\nGunakan link dari youtube.com atau youtu.be.');
            }

            logger.info(`Downloading audio from: ${url}`);

            await helpers.reactProcessing(sock, msg);

            const outputTemplate = path.join(this.tempDir, `yt_audio_${Date.now()}.%(ext)s`);

            // --print dipakai sekaligus untuk mengambil judul video tanpa
            // request tambahan. Prefix mencegah output dianggap JSON.
            const printedTitle: any = await ytdlpExec(url, {
                ...this.getYtDlpCommonOptions(),
                extractAudio: true,
                audioFormat: 'mp3',
                audioQuality: 0,
                output: outputTemplate,
                preferFreeFormats: true,
                addMetadata: true,
                noSimulate: true,
                print: 'VIDEO_TITLE:%(title)s'
            });

            const title = typeof printedTitle === 'string' && printedTitle.startsWith('VIDEO_TITLE:')
                ? printedTitle.slice('VIDEO_TITLE:'.length)
                : printedTitle;

            const expectedPath = outputTemplate.replace('.%(ext)s', '.mp3');
            tempFilePath = expectedPath;

            if (!fs.existsSync(tempFilePath)) {
                throw new Error('File download gagal');
            }

            const stats = fs.statSync(tempFilePath);
            logger.info(`Audio file size: ${(stats.size / 1024 / 1024).toFixed(2)}MB`);

            if (stats.size > this.maxAudioSize) {
                logger.warn('File terlalu besar');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Audio terlalu besar (${(stats.size / 1024 / 1024).toFixed(2)}MB).\n\nLimit: ${Math.round(this.maxAudioSize / 1024 / 1024)}MB untuk audio.`);
            }

            const audioBuffer = fs.readFileSync(tempFilePath);
            const fileName = `${this.buildAudioFileName(title)}.mp3`;

            logger.info(`Mengirim audio sebagai dokumen: ${fileName}`);

            // Kirim sebagai dokumen audio supaya tampil seperti file, bukan VN.
            await helpers.replyDocumentWithTyping(sock, msg, audioBuffer, fileName, 'audio/mpeg', '', 1500);

            await helpers.reactSuccess(sock, msg);
            logger.success('Audio berhasil dikirim! ');

        } catch (error: any) {
            logger.error('Error downloading audio:', error.message);
            await helpers.reactError(sock, msg);

            if (error.message.includes('Video unavailable')) {
                await helpers.replyWithTyping(sock, msg, 'Video tidak tersedia atau sudah dihapus.');
            } else if (error.message.includes('Private video')) {
                await helpers.replyWithTyping(sock, msg, 'Video ini bersifat private.');
            } else {
                await helpers.replyWithTyping(sock, msg, 'Gagal mendownload audio.\n\nPastikan link valid dan video tersedia.');
            }
        } finally {
            this.cleanupTempFiles([tempFilePath]);
        }
    }

    async downloadVideo(msg: Msg, sock: Sock, messageBody: string) {
        let tempFilePath = null;

        try {
            logger.info('Memproses command /yt');
            await helpers.reactCommandReceived(sock, msg);

            const url = await this.extractURL(messageBody, msg);

            if (!url) {
                logger.warn('URL tidak ditemukan');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Format: /yt [link youtube]\n\nContoh:\n/yt https://www.youtube.com/watch?v=xxxxx\n\nAtau reply pesan yang ada link YouTube dengan /yt');
            }

            if (!this.isValidYouTubeURL(url)) {
                logger.warn('URL tidak valid');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, 'Link YouTube tidak valid.\n\nGunakan link dari youtube.com atau youtu.be.');
            }

            logger.info(`Downloading video from: ${url}`);

            await helpers.reactProcessing(sock, msg);

            const outputTemplate = path.join(this.tempDir, `yt_video_${Date.now()}.%(ext)s`);
            const expectedPath = outputTemplate.replace('.%(ext)s', '.mp4');
            tempFilePath = expectedPath;

            try {
                await ytdlpExec(url, {
                    ...this.getYtDlpCommonOptions(),
                    format: 'best[ext=mp4]/best',
                    output: outputTemplate
                });
            } catch (dlError: any) {
                if (!fs.existsSync(tempFilePath) || fs.statSync(tempFilePath).size === 0) {
                    throw dlError;
                }
                logger.warn('yt-dlp exited with error but file downloaded');
            }

            if (!fs.existsSync(tempFilePath)) {
                throw new Error('File download gagal');
            }

            const stats = fs.statSync(tempFilePath);
            logger.info(`Video file size: ${(stats.size / 1024 / 1024).toFixed(2)}MB`);

            if (stats.size > this.maxVideoSize) {
                logger.warn('File terlalu besar');
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, `Video terlalu besar (${(stats.size / 1024 / 1024).toFixed(2)}MB).\n\nLimit: 100MB.\n\nCoba video lebih pendek atau gunakan /ytmp3.`);
            }

            const videoBuffer = fs.readFileSync(tempFilePath);

            logger.info('Mengirim video...');

            // ✅ REPLY KE USER (VIDEO AS PREVIEW!)
            await helpers.replyVideoWithTyping(sock, msg, videoBuffer);

            await helpers.reactSuccess(sock, msg);
            logger.success('Video berhasil dikirim! ');

        } catch (error: any) {
            logger.error('Error downloading video:', error.message);
            await helpers.reactError(sock, msg);

            if (error.message.includes('Video unavailable')) {
                await helpers.replyWithTyping(sock, msg, 'Video tidak tersedia atau sudah dihapus.');
            } else if (error.message.includes('Private video')) {
                await helpers.replyWithTyping(sock, msg, 'Video ini bersifat private.');
            } else {
                await helpers.replyWithTyping(sock, msg, 'Gagal mendownload video.\n\nPastikan link valid dan video tersedia.');
            }
        } finally {
            this.cleanupTempFiles([tempFilePath]);
        }
    }

    async extractURL(messageBody: any, msg: any) {
        const text = messageBody.replace(/^[\.\/](ytmp3|yt)\s+/i, '').trim();
        const urlRegex = /(https?:\/\/)?((?:www|m|music)\.)?(youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s]+/gi;
        let matches = text.match(urlRegex);

        if (matches) {
            return this.cleanUrl(matches[0]);
        }

        const quoted = await helpers.getQuotedMessage(msg);
        if (quoted) {
            const quotedText = this.getTextFromMessage(quoted.message);
            matches = quotedText?.match(urlRegex);
            if (matches) {
                logger.info('URL found in quoted message');
                return this.cleanUrl(matches[0]);
            }
        }

        return null;
    }

    cleanUrl(url: any) {
        return (url || '').replace(/[)\].,;:!?'"]+$/, '');
    }

    buildAudioFileName(title: any) {
        const cleaned = (typeof title === 'string' ? title : '')
            .replace(/[\r\n\t]+/g, ' ')
            .replace(/[\\/:*?"<>|]+/g, ' ')
            .replace(/\s+/g, ' ')
            .replace(/^[.\s]+|[.\s]+$/g, '')
            .slice(0, 120)
            .trim();

        return cleaned || `ytmp3-${Date.now()}`;
    }

    getTextFromMessage(message: any) {
        if (message?.conversation) return message.conversation;
        if (message?.extendedTextMessage?.text) return message.extendedTextMessage.text;
        return '';
    }

    isValidYouTubeURL(url: any) {
        try {
            const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
            const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
            const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
            const idPattern = /^[A-Za-z0-9_-]{11}$/;

            if (host === 'youtu.be') {
                const id = pathname.split('/')[1];
                return idPattern.test(id || '');
            }

            if (host === 'youtube-nocookie.com') {
                const match = pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})$/);
                return !!match && idPattern.test(match[1]);
            }

            if (!['youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
                return false;
            }

            if (pathname === '/watch') {
                const id = parsed.searchParams.get('v');
                return idPattern.test(id || '');
            }

            const match = pathname.match(/^\/(?:embed|v|shorts|live)\/([A-Za-z0-9_-]{11})$/);
            return !!match && idPattern.test(match[1]);
        } catch (error: any) {
            return false;
        }
    }

    cleanupTempFiles(files: any) {
        files.forEach((file: any) => {
            if (file && fs.existsSync(file)) {
                try {
                    fs.unlinkSync(file);
                    logger.info('Cleaned up temp file');
                } catch (error: any) {
                    logger.warn('Failed to cleanup:', error.message);
                }
            }
        });
    }
}

export default new YouTubeDownloader();