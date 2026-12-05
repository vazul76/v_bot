// Load .env paling awal agar env yang dibaca saat modul di-import
// (mis. MEDIA_QUEUE_CONCURRENCY) sudah tersedia.
import './config';
import WABot from './bot';
import logger from './utils/logger';

const bot = new WABot();

// Handle process termination
process.on('SIGINT', async () => {
    logger.warn('Received SIGINT, closing bot...');
    await bot.stop();
    process.exit(0);
});

process.on('SIGTERM', async () => {
    logger.warn('Received SIGTERM, closing bot...');
    await bot.stop();
    process.exit(0);
});

process.on('uncaughtException', (error: any) => {
    logger.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (error: any) => {
    logger.error('Unhandled Rejection:', error);
});

// Start bot
bot.initialize();