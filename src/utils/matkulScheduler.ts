import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import logger from './logger';
import notifTargets from './notifTargets';

const MATKUL_DB_PATH = path.join(__dirname, '../../data/matkul.json');
const DAYS_MAP: Record<number, string> = {
    0: 'Minggu',
    1: 'Senin',
    2: 'Selasa',
    3: 'Rabu',
    4: 'Kamis',
    5: 'Jumat',
    6: 'Sabtu'
};

class MatkulScheduler {    eveningSchedulerJob: any;
    morningSchedulerJob: any;

    constructor() {
        this.morningSchedulerJob = null;
        this.eveningSchedulerJob = null;
    }

    loadMatkul() {
        try {
            if (!fs.existsSync(MATKUL_DB_PATH)) {
                return [];
            }
            const data = fs.readFileSync(MATKUL_DB_PATH, 'utf8');
            return JSON.parse(data || '[]');
        } catch (error: any) {
            logger.error('Error loading matkul in scheduler:', error);
            return [];
        }
    }

    getTodayMatkul() {
        const today = new Date();
        const dayName = DAYS_MAP[today.getDay()];

        const matkulList = this.loadMatkul();
        return matkulList.filter((matkul: any) => matkul.hari === dayName);
    }

    getTomorrowMatkul() {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const dayName = DAYS_MAP[tomorrow.getDay()];

        const matkulList = this.loadMatkul();
        return matkulList.filter((matkul: any) => matkul.hari === dayName);
    }

    sortMatkulByTime(matkulList: any) {
        // Sort matkul by start time (jam format: HH.MM-HH.MM)
        return matkulList.sort((a: any, b: any) => {
            const timeA = a.jam.split('-')[0].replace('.', ':');
            const timeB = b.jam.split('-')[0].replace('.', ':');
            return timeA.localeCompare(timeB);
        });
    }

    formatReminderMessage() {
        const todayMatkul = this.getTodayMatkul();

        if (todayMatkul.length === 0) {
            return null;
        }

        const sortedMatkul = this.sortMatkulByTime(todayMatkul);

        let message = `*REMINDER MATKUL HARI INI*\n`;
        message += `${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}\n\n`;

        sortedMatkul.forEach((matkul: any, index: any) => {
            message += `${index + 1}. *${matkul.nama}*\n`;
            message += `Jam: ${matkul.jam}\n`;
            message += `Tempat: ${matkul.tempat}\n`;
            message += '\n';
        });

        message += '_Jangan lupa siapkan diri._';
        return message;
    }

    formatEveningReminderMessage() {
        const tomorrowMatkul = this.getTomorrowMatkul();

        if (tomorrowMatkul.length === 0) {
            return null;
        }

        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);

        const sortedMatkul = this.sortMatkulByTime(tomorrowMatkul);

        let message = `*REMINDER MATKUL BESOK*\n`;
        message += `${tomorrow.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}\n\n`;

        sortedMatkul.forEach((matkul: any, index: any) => {
            message += `${index + 1}. *${matkul.nama}*\n`;
            message += `Jam: ${matkul.jam}\n`;
            message += `Tempat: ${matkul.tempat}\n`;
            message += '\n';
        });

        message += '_Jangan lupa siapkan diri._';
        return message;
    }

    async sendToTargets(sock: any, message: string, targets: string[]) {
        for (const jid of targets) {
            try {
                await sock.sendMessage(jid, { text: message });
            } catch (error: any) {
                logger.warn(`MatkulScheduler: gagal kirim ke ${jid}: ${error.message}`);
            }
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
    }

    start(sock: any) {
        if (!sock) {
            logger.warn('MatkulScheduler: sock not available');
            return;
        }

        // Schedule for 05:00 every day - reminder for today's matkul
        // Cron format: minute hour day month dayOfWeek
        this.morningSchedulerJob = cron.schedule('0 5 * * *', async () => {
            try {
                logger.info('MatkulScheduler: Running daily reminder check at 05:00');

                const reminderMessage = this.formatReminderMessage();
                if (!reminderMessage) {
                    logger.info('MatkulScheduler: No matkul today, no morning reminder sent');
                    return;
                }

                const targets = notifTargets.getTargets('matkul');
                if (targets.length === 0) {
                    logger.info('MatkulScheduler: No matkul notif target registered, skipping morning reminder');
                    return;
                }

                await this.sendToTargets(sock, reminderMessage, targets);
                logger.info(`MatkulScheduler: Morning reminder sent to ${targets.length} target`);
            } catch (error: any) {
                logger.error('MatkulScheduler: Error sending morning reminder:', error);
            }
        });

        // Schedule for 20:00 every day - reminder for tomorrow's matkul
        this.eveningSchedulerJob = cron.schedule('0 20 * * *', async () => {
            try {
                logger.info('MatkulScheduler: Running evening reminder check at 20:00');

                const eveningReminderMessage = this.formatEveningReminderMessage();
                if (!eveningReminderMessage) {
                    logger.info('MatkulScheduler: No matkul tomorrow, no evening reminder sent');
                    return;
                }

                const targets = notifTargets.getTargets('matkul');
                if (targets.length === 0) {
                    logger.info('MatkulScheduler: No matkul notif target registered, skipping evening reminder');
                    return;
                }

                await this.sendToTargets(sock, eveningReminderMessage, targets);
                logger.info(`MatkulScheduler: Evening reminder sent to ${targets.length} target`);
            } catch (error: any) {
                logger.error('MatkulScheduler: Error sending evening reminder:', error);
            }
        });

        logger.info('MatkulScheduler: Initialized - reminders at 05:00 (today\'s matkul) and 20:00 (tomorrow\'s matkul) every day');
    }

    stop() {
        if (this.morningSchedulerJob) {
            this.morningSchedulerJob.stop();
            logger.info('MatkulScheduler: Morning scheduler stopped');
        }
        if (this.eveningSchedulerJob) {
            this.eveningSchedulerJob.stop();
            logger.info('MatkulScheduler: Evening scheduler stopped');
        }
    }

    // For testing purposes - send reminder immediately
    async sendTestReminder(sock: any) {
        try {
            const reminderMessage = this.formatReminderMessage();
            if (!reminderMessage) {
                logger.info('MatkulScheduler: No matkul today for test reminder');
                return false;
            }

            const targets = notifTargets.getTargets('matkul');
            if (targets.length === 0) {
                logger.info('MatkulScheduler: No matkul notif target registered for test reminder');
                return false;
            }

            await this.sendToTargets(sock, reminderMessage, targets);
            logger.info(`MatkulScheduler: Test reminder sent to ${targets.length} target`);
            return true;
        } catch (error: any) {
            logger.error('MatkulScheduler: Error sending test reminder:', error);
            return false;
        }
    }
}

export default new MatkulScheduler();
