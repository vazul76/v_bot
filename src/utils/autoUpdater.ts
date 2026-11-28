import cron from 'node-cron';
import { exec } from 'child_process';
import path from 'path';
import logger from './logger';
import os from 'os';

class AutoUpdater {    isUpdating: any;
    lastUpdateTime: any;
    updateTask: any;

    constructor() {
        this.updateTask = null;
        this.isUpdating = false;
        this.lastUpdateTime = null;
    }

    start(timeString: any = '0 0 * * *') {
        // Default: 00:00 setiap hari (WIB timezone)
        // Format: minute hour day month dayOfWeek
        // '0 0 * * *' = 00:00 setiap hari
        
        try {
            this.updateTask = cron.schedule(timeString, async () => {
                if (this.isUpdating) {
                    logger.warn('Auto-update already running, skipping this schedule');
                    return;
                }
                await this.performUpdate();
            }, {
                scheduled: true,
                timezone: 'Asia/Jakarta' // WIB timezone
            } as any);

            logger.success(`Auto-updater started! Schedule: ${timeString} (WIB)`);
        } catch (error: any) {
            logger.error('Failed to start auto-updater:', error.message);
        }
    }

    async performUpdate() {
        this.isUpdating = true;
        const startTime = new Date();
        
        try {
            logger.info('🔄 Starting auto-update process...');
            this.lastUpdateTime = startTime;

            const platform = os.platform();
            
            // Step 1: Update npm packages
            logger.info('📦 Updating npm packages...');
            await this.executeCommand('npm update', 'npm packages');

            // Step 2: Update yt-dlp
            logger.info('🎬 Updating yt-dlp...');
            if (platform === 'win32') {
                await this.executeCommand('pip install --upgrade yt-dlp', 'yt-dlp (Windows)');
            } else {
                // Linux/Mac
                await this.executeCommand('pip3 install --upgrade yt-dlp', 'yt-dlp (Unix)');
            }

            const endTime = new Date();
            const duration = ((endTime.getTime() - startTime.getTime()) / 1000 / 60).toFixed(2);
            
            logger.success(`✅ Auto-update completed! (${duration} minutes)`);
            logger.info(`Last update: ${startTime.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })}`);

        } catch (error: any) {
            logger.error('❌ Auto-update failed:', error.message);
        } finally {
            this.isUpdating = false;
        }
    }

    async executeCommand(command: any, description: any) {
        return new Promise((resolve: any, reject: any) => {
            exec(command, { cwd: process.cwd() }, (error: any, stdout: any, stderr: any) => {
                if (error) {
                    logger.warn(`⚠️  ${description} update warning:`, error.message);
                    // Don't reject, continue with next update
                    resolve();
                } else {
                    logger.info(`✓ ${description} updated successfully`);
                    resolve();
                }
            });
        });
    }

    stop() {
        if (this.updateTask) {
            this.updateTask.stop();
            logger.info('Auto-updater stopped');
        }
    }

    getStatus() {
        return {
            isRunning: this.updateTask !== null,
            isUpdating: this.isUpdating,
            lastUpdateTime: this.lastUpdateTime
        };
    }

    // Method untuk manual trigger update
    async manualUpdate() {
        if (this.isUpdating) {
            logger.warn('Update already in progress, please wait');
            return false;
        }
        await this.performUpdate();
        return true;
    }
}

export default new AutoUpdater();
