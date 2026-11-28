import logger from './logger';
import config from '../config';
import { promises as dns } from 'dns';
import ytdlp from 'yt-dlp-exec';
import axios from 'axios';
import Groq from 'groq-sdk';
import * as googleTTS from 'google-tts-api';
import QRCode from 'qrcode';

class HealthChecker {    adminNumber: any;
    failedChecks: any;
    lastCheckTime: any;
    sock: any;

    constructor() {
        this.adminNumber = null; // Will be set from bot.js
        this.sock = null; // WhatsApp socket
        this.lastCheckTime = null;
        this.failedChecks = new Set();
    }

    setAdmin(number: any, sock: any) {
        this.adminNumber = number;
        this.sock = sock;
        logger.info(`Health check admin set to: ${number}`);
    }

    async checkAll() {
        logger.info('Running health checks...');
        this.lastCheckTime = new Date();
        const results = [];

        // Test YouTube
        try {
            await ytdlp('https://www.youtube.com/watch?v=dQw4w9WgXcQ', {
                dumpJson: true,
                noWarnings: true,
                skipDownload: true
            });
            results.push({ name: 'YouTube (yt-dlp)', status: 'ok', error: null });
            this.failedChecks.delete('youtube');
        } catch (error: any) {
            results.push({ name: 'YouTube (yt-dlp)', status: 'failed', error: error.message });
            this.failedChecks.add('youtube');
        }

        // Test TikTok
        try {
            await ytdlp('https://www.tiktok.com/@tiktok/video/7106594312292453675', {
                dumpJson: true,
                noWarnings: true,
                skipDownload: true
            });
            results.push({ name: 'TikTok (yt-dlp)', status: 'ok', error: null });
            this.failedChecks.delete('tiktok');
        } catch (error: any) {
            results.push({ name: 'TikTok (yt-dlp)', status: 'failed', error: error.message });
            this.failedChecks.add('tiktok');
        }

        // Test Instagram - Skip automated testing due to anti-bot measures
        // Instagram works fine on real usage but fails on automated checks
        results.push({ name: 'Instagram (yt-dlp)', status: 'warning', error: 'Auto-test disabled (works on real usage)' });

        // Test Twitter - Skip automated testing due to anti-bot measures
        // Twitter works fine on real usage but fails on automated checks
        results.push({ name: 'Twitter/X (yt-dlp)', status: 'warning', error: 'Auto-test disabled (works on real usage)' });

        // Test Facebook
        try {
            const response = await axios.get('https://www.facebook.com/', { timeout: 5000 });
            if (response.status === 200) {
                results.push({ name: 'Facebook API', status: 'ok', error: null });
                this.failedChecks.delete('facebook');
            } else {
                throw new Error('Unexpected response');
            }
        } catch (error: any) {
            results.push({ name: 'Facebook API', status: 'failed', error: error.message });
            this.failedChecks.add('facebook');
        }

        // Test BMKG Weather API
        try {
            const response = await axios.get('https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=34.04.06.2004', { timeout: 5000 });
            if (response.data && response.data.data) {
                results.push({ name: 'BMKG Weather API', status: 'ok', error: null });
                this.failedChecks.delete('bmkg');
            } else {
                throw new Error('Invalid response format');
            }
        } catch (error: any) {
            results.push({ name: 'BMKG Weather API', status: 'failed', error: error.message });
            this.failedChecks.add('bmkg');
        }

        // Test Groq AI
        try {
            if (process.env.GROQ_API_KEY) {
                const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
                const modelCandidates = [
                    config.groqModel,
                    'openai/gpt-oss-20b',
                    'groq/compound-mini',
                    'qwen/qwen3.8-27b',
                    'qwen/qwen3.6-27b',
                    'openai/gpt-oss-120b'
                ].filter((value: any, index: any, arr: any) => value && arr.indexOf(value) === index);

                let healthCheckPassed = false;
                let lastGroqError = null;

                for (const model of modelCandidates) {
                    try {
                        await groq.chat.completions.create({
                            messages: [{ role: 'user', content: 'test' }],
                            model,
                            max_tokens: 10
                        });
                        healthCheckPassed = true;
                        break;
                    } catch (error: any) {
                        lastGroqError = error;
                        const errorCode = error?.error?.code || '';
                        const message = error?.message || '';
                        const isModelError = errorCode === 'model_not_found' ||
                            errorCode === 'model_decommissioned' ||
                            message.includes('does not exist or you do not have access') ||
                            message.includes('decommissioned');

                        if (!isModelError) {
                            throw error;
                        }
                    }
                }

                if (!healthCheckPassed) {
                    throw lastGroqError || new Error('No Groq model available');
                }

                results.push({ name: 'Groq AI Translation', status: 'ok', error: null });
                this.failedChecks.delete('groq');
            } else {
                results.push({ name: 'Groq AI Translation', status: 'warning', error: 'API key not set (optional)' });
            }
        } catch (error: any) {
            results.push({ name: 'Groq AI Translation', status: 'failed', error: error.message });
            this.failedChecks.add('groq');
        }

        // Test VirusTotal
        try {
            if (process.env.VT_API_KEY) {
                await axios.get('https://www.virustotal.com/api/v3/ip_addresses/8.8.8.8', {
                    headers: { 'x-apikey': process.env.VT_API_KEY },
                    timeout: 5000
                });
                results.push({ name: 'VirusTotal API', status: 'ok', error: null });
                this.failedChecks.delete('virustotal');
            } else {
                results.push({ name: 'VirusTotal API', status: 'warning', error: 'API key not set (optional)' });
            }
        } catch (error: any) {
            results.push({ name: 'VirusTotal API', status: 'failed', error: error.message });
            this.failedChecks.add('virustotal');
        }

        // Test Google TTS
        try {
            await googleTTS.getAudioUrl('test', { lang: 'id', slow: false });
            results.push({ name: 'Google TTS', status: 'ok', error: null });
            this.failedChecks.delete('tts');
        } catch (error: any) {
            results.push({ name: 'Google TTS', status: 'failed', error: error.message });
            this.failedChecks.add('tts');
        }

        // Test CoinGecko (crypto price)
        try {
            const response = await axios.get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd', { timeout: 8000 });
            if (response.data?.bitcoin?.usd) {
                results.push({ name: 'CoinGecko API (Crypto)', status: 'ok', error: null });
                this.failedChecks.delete('coingecko');
            } else {
                throw new Error('Invalid response format');
            }
        } catch (error: any) {
            results.push({ name: 'CoinGecko API (Crypto)', status: 'failed', error: error.message });
            this.failedChecks.add('coingecko');
        }

        // Test Yahoo Finance (gold/silver/IHSG)
        try {
            const response = await axios.get('https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1d&range=1d', {
                timeout: 8000,
                headers: { 'User-Agent': 'Mozilla/5.0' }
            });
            if (response.data?.chart?.result?.[0]) {
                results.push({ name: 'Yahoo Finance (Gold/Silver/IHSG)', status: 'ok', error: null });
                this.failedChecks.delete('yahoo');
            } else {
                throw new Error('Invalid response format');
            }
        } catch (error: any) {
            results.push({ name: 'Yahoo Finance (Gold/Silver/IHSG)', status: 'failed', error: error.message });
            this.failedChecks.add('yahoo');
        }

        // Test ip-api.com (nslookup)
        try {
            const response = await axios.get('http://ip-api.com/json/8.8.8.8?fields=status,country,isp', { timeout: 5000 });
            if (response.data?.status === 'success') {
                results.push({ name: 'ip-api.com (NSLookup)', status: 'ok', error: null });
                this.failedChecks.delete('ipapi');
            } else {
                throw new Error('Invalid response');
            }
        } catch (error: any) {
            results.push({ name: 'ip-api.com (NSLookup)', status: 'failed', error: error.message });
            this.failedChecks.add('ipapi');
        }

        // Test DNS resolution (nslookup)
        try {
            await dns.resolve4('google.com');
            results.push({ name: 'DNS Resolution (NSLookup)', status: 'ok', error: null });
            this.failedChecks.delete('dns');
        } catch (error: any) {
            results.push({ name: 'DNS Resolution (NSLookup)', status: 'failed', error: error.message });
            this.failedChecks.add('dns');
        }

        // Test QR Code library
        try {
            await QRCode.toBuffer('test', { type: 'png', width: 64 });
            results.push({ name: 'QR Code Generator', status: 'ok', error: null });
            this.failedChecks.delete('qrcode');
        } catch (error: any) {
            results.push({ name: 'QR Code Generator', status: 'failed', error: error.message });
            this.failedChecks.add('qrcode');
        }

        // Test Encode/Decode (local — no API)
        try {
            const b64 = Buffer.from('test', 'utf8').toString('base64');
            const decoded = Buffer.from(b64, 'base64').toString('utf8');
            if (decoded !== 'test') throw new Error('Encode/decode mismatch');
            results.push({ name: 'Encode/Decode (local)', status: 'ok', error: null });
        } catch (error: any) {
            results.push({ name: 'Encode/Decode (local)', status: 'failed', error: error.message });
        }

        return results;
    }

    async sendReport(results: any) {
        if (!this.adminNumber || !this.sock) {
            logger.warn('Admin number not set, skipping health report');
            return;
        }

        const failed = results.filter((r: any) => r.status === 'failed');
        const warning = results.filter((r: any) => r.status === 'warning');
        const passed = results.filter((r: any) => r.status === 'ok');

        let message = '*Bot Health Check Report*\n\n';
        message += `Tanggal: ${new Date().toLocaleString('id-ID')}\n\n`;

        if (failed.length > 0) {
            message += '*Failed Services:*\n';
            failed.forEach((r: any) => {
                message += `• ${r.name}\n  Error: ${r.error.substring(0, 100)}\n\n`;
            });
        }

        if (warning.length > 0) {
            message += '*Warnings:*\n';
            warning.forEach((r: any) => {
                message += `• ${r.name}\n  ${r.error}\n\n`;
            });
        }

        message += `*Healthy Services:* ${passed.length}\n`;
        passed.forEach((r: any) => {
            message += `• ${r.name}\n`;
        });

        message += `\n*Summary:* ${passed.length}/${results.length} services healthy`;

        if (failed.length > 0) {
            message += `\n\n*Action Required:*\n`;
            if (this.failedChecks.has('youtube') || this.failedChecks.has('tiktok')) {
                message += '• Update yt-dlp: `/health update`\n';
            }
            if (this.failedChecks.has('coingecko')) {
                message += '• CoinGecko mungkin rate-limit, coba lagi nanti\n';
            }
            if (this.failedChecks.has('yahoo')) {
                message += '• Yahoo Finance tidak merespons, cek koneksi\n';
            }
            if (this.failedChecks.has('ipapi')) {
                message += '• ip-api.com tidak merespons, cek koneksi\n';
            }
            if (this.failedChecks.has('qrcode')) {
                message += '• QR Code: jalankan `npm install qrcode`\n';
            }
        }

        try {
            await this.sock.sendMessage(this.adminNumber, { text: message });
            logger.info('Health report sent to admin');
        } catch (error: any) {
            logger.error('Failed to send health report:', error.message);
        }
    }

    formatReport(results: any) {
        let report = '\nBot Health Check Report\n';
        report += '='.repeat(50) + '\n';
        
        results.forEach((r: any) => {
            report += `${r.status} ${r.name}\n`;
            if (r.error) {
                report += `   └─ ${r.error.substring(0, 80)}\n`;
            }
        });

        const failed = results.filter((r: any) => r.status === 'failed').length;
        const passed = results.filter((r: any) => r.status === 'ok').length;
        
        report += '='.repeat(50) + '\n';
        report += `Summary: ${passed}/${results.length} services healthy\n`;

        return report;
    }
}

export default new HealthChecker();
