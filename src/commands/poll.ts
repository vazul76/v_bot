import type { Msg, Sock, CommandDefinition } from '../types';
import logger from '../utils/logger';
import helpers from '../utils/helpers';

class PollCommand {    commands: CommandDefinition[];

    constructor() {
        this.commands = [
            { name: 'poll', method: 'createPoll', description: 'Buat Polling' },
            { name: 'pool', method: 'createPoll', description: 'Buat Polling (Alias)' }
        ];
    }
    async createPoll(msg: Msg, sock: Sock, messageBody: string) {
        try {
            // Remove command (/poll or /pool)
            const content = messageBody.replace(/^\/(poll|pool)\s+/i, '').trim();

            // Split by comma or pipe
            let parts = content.split(',').map((p: any) => p.trim()).filter((p: any) => p.length > 0);

            // Fallback to pipe | if parts are insufficient with comma
            if (parts.length < 3 && content.includes('|')) {
                parts = content.split('|').map((p: any) => p.trim()).filter((p: any) => p.length > 0);
            }

            if (parts.length < 3) {
                await helpers.reactError(sock, msg);
                await helpers.replyWithTyping(sock, msg, 'Format salah.\n\nContoh:\n/poll Makan apa?, Nasi Goreng, Mie Ayam\n\n(Minimal ada 1 pertanyaan dan 2 opsi)');
                return;
            }

            const question = parts[0];
            const options = parts.slice(1);

            logger.info(`Creating poll: "${question}" with options: ${options.join(', ')}`);
            await helpers.reactCommandReceived(sock, msg);

            // Send Poll with reply
            await sock.sendMessage(msg.key.remoteJid, {
                poll: {
                    name: question,
                    values: options,
                    selectableCount: 1
                }
            }, {
                quoted: msg
            });

            logger.success('Poll sent successfully');

        } catch (error: any) {
            logger.error('Error creating poll:', error);
            await helpers.reactError(sock, msg);
        }
    }
}

export default new PollCommand();
