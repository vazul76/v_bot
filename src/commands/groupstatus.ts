import type { Msg, Sock, CommandDefinition } from '../types';
import crypto from 'crypto';
import { generateWAMessageContent,
    generateWAMessageFromContent,
    getContentType,
    jidNormalizedUser,
    normalizeMessageContent } from '@whiskeysockets/baileys';
import logger from '../utils/logger';
import helpers from '../utils/helpers';

const MAX_TEXT_LENGTH = 700;
const MAX_CAPTION_LENGTH = 1024;
const STATUS_BACKGROUND = '#128C7E';
const STATUS_FONT = 1;
const STATUS_SOURCE: Record<string, number> = {
    image: 0,
    video: 1,
    audio: 3,
    text: 4
};
const ACK_TIMEOUT_MS = 15000;

class GroupStatusCommand {    ackWatchers: any;
    commands: CommandDefinition[];
    pendingGroupStatus: any;

    constructor() {
        this.commands = [
            { name: 'tosg', method: 'execute', description: 'Buat story grup' }
        ];
        this.ackWatchers = new Map();
        // Media group status harus dikirim top-level dulu agar Baileys
        // menghitung atribut mediatype, lalu dibungkus di patch hook.
        this.pendingGroupStatus = new WeakSet();
    }

    async execute(msg: Msg, sock: Sock, messageBody: string) {
        try {
            const chatId = msg.key?.remoteJid;

            if (!chatId?.endsWith('@g.us')) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(
                    sock,
                    msg,
                    '/tosg hanya bisa dipakai di dalam grup.'
                );
            }

            await helpers.reactCommandReceived(sock, msg);

            const textAfter = String(messageBody || '')
                .replace(/^\/tosg\b\s*/i, '')
                .trim();

            const content = await this.buildContent(msg, sock, textAfter);

            if (!content) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, this.getUsageText());
            }

            const validationError = this.validateContent(content);
            if (validationError) {
                await helpers.reactError(sock, msg);
                return helpers.replyWithTyping(sock, msg, validationError);
            }

            await helpers.reactProcessing(sock, msg);

            await this.sendGroupStatus(sock, chatId, content);

            await helpers.reactSuccess(sock, msg);
            await helpers.replyWithTyping(
                sock,
                msg,
                'Story grup sudah dikirim.',
                600
            );
            logger.success(`Story grup terkirim ke ${chatId}`);
        } catch (error: any) {
            logger.error('Error membuat story grup:', error.message);
            logger.error('Stack trace:', error.stack);

            await helpers.reactError(sock, msg);
            await helpers.replyWithTyping(
                sock,
                msg,
                'Gagal membuat story grup.\n\nPastikan bot masih anggota grup dan media tidak melebihi batas WhatsApp.\n\nError: ' + error.message
            );
        }
    }

    /**
     * Tentukan isi story dari media langsung, media yang di-reply, atau teks.
     * Prioritas: media langsung -> media quoted -> teks setelah /tosg -> teks quoted.
     */
    async buildContent(msg: any, sock: any, textAfter: any) {
        const direct = normalizeMessageContent(msg.message);
        const directMedia = this.getMediaInfo(direct);

        if (directMedia) {
            const buffer = await helpers.downloadMedia(sock, msg);
            if (!buffer) {
                throw new Error('Media gagal diunduh.');
            }

            return this.buildMediaContent(directMedia, buffer, textAfter || directMedia.caption);
        }

        const quoted = await helpers.getQuotedMessage(msg);

        if (quoted?.message) {
            const quotedContent = normalizeMessageContent(quoted.message);
            const quotedMedia = this.getMediaInfo(quotedContent);

            if (quotedMedia) {
                const buffer = await helpers.downloadMedia(sock, {
                    key: msg.key,
                    message: quoted.message
                });

                if (!buffer) {
                    throw new Error('Media yang di-reply gagal diunduh.');
                }

                return this.buildMediaContent(
                    quotedMedia,
                    buffer,
                    textAfter || quotedMedia.caption
                );
            }

            if (!textAfter) {
                const quotedText = this.extractText(quotedContent);
                if (quotedText) {
                    return { type: 'text', text: quotedText };
                }
            }
        }

        if (textAfter) {
            return { type: 'text', text: textAfter };
        }

        return null;
    }

    getMediaInfo(content: any) {
        if (!content) return null;

        if (content.imageMessage) {
            return {
                type: 'image',
                mimetype: content.imageMessage.mimetype || 'image/jpeg',
                caption: (content.imageMessage.caption || '').trim()
            };
        }

        if (content.videoMessage) {
            return {
                type: 'video',
                mimetype: content.videoMessage.mimetype || 'video/mp4',
                caption: (content.videoMessage.caption || '').trim()
            };
        }

        if (content.audioMessage) {
            return {
                type: 'audio',
                mimetype: content.audioMessage.mimetype || 'audio/mp4',
                ptt: Boolean(content.audioMessage.ptt),
                caption: ''
            };
        }

        return null;
    }

    buildMediaContent(media: any, buffer: any, caption: any = '') {
        const cleanCaption = String(caption || '').trim();

        if (media.type === 'image') {
            return {
                type: 'image',
                mimetype: media.mimetype,
                caption: cleanCaption,
                content: { image: buffer, caption: cleanCaption }
            };
        }

        if (media.type === 'video') {
            return {
                type: 'video',
                mimetype: media.mimetype,
                caption: cleanCaption,
                content: { video: buffer, caption: cleanCaption }
            };
        }

        return {
            type: 'audio',
            mimetype: media.mimetype,
            ptt: media.ptt,
            content: {
                audio: buffer,
                mimetype: media.mimetype,
                ptt: media.ptt
            }
        };
    }

    validateContent(content: any) {
        if (content.type === 'text' && content.text.length > MAX_TEXT_LENGTH) {
            return `Teks story terlalu panjang. Maksimal ${MAX_TEXT_LENGTH} karakter.`;
        }

        if (content.caption && content.caption.length > MAX_CAPTION_LENGTH) {
            return `Caption story terlalu panjang. Maksimal ${MAX_CAPTION_LENGTH} karakter.`;
        }

        return null;
    }

    /**
     * Kirim group status memakai wrapper groupStatusMessageV2 ke JID grup.
     * Baileys belum menyediakan API tingkat tinggi untuk fitur ini.
     */
    async sendGroupStatus(sock: any, groupJid: any, content: any) {
        const userJid = jidNormalizedUser(sock.user?.id) || sock.user?.id;
        const groupInfo = await this.getGroupInfo(sock, groupJid);

        logger.info('[SG] Memulai pengiriman group status', {
            groupJid,
            groupSubject: groupInfo.subject,
            participants: groupInfo.participants,
            botJid: sock.user?.id || null,
            botLid: sock.user?.lid || null,
            botAdmin: groupInfo.botAdmin,
            announce: groupInfo.announce,
            isCommunity: groupInfo.isCommunity,
            contentType: content.type,
            textLength: content.text?.length ?? null,
            captionLength: content.caption?.length ?? null,
            mediaBytes: this.getMediaBytes(content)
        });

        const options: any = {
            upload: sock.waUploadToServer
        };

        if (content.type === 'text') {
            options.backgroundColor = STATUS_BACKGROUND;
            options.font = STATUS_FONT;
        } else if (content.type === 'audio' && content.ptt) {
            options.backgroundColor = STATUS_BACKGROUND;
        }

        const messageContent = content.content || { text: content.text };
        const inner = await generateWAMessageContent(messageContent, options);

        this.applyGroupStatusContext(inner, content.type, userJid);

        const isText = content.type === 'text';
        let relayContent: any = inner;

        if (isText) {
            // Teks sudah terbukti bekerja dengan wrapper langsung.
            // messageSecret harus sama di wrapper dan isi pesan agar client
            // bisa mendekripsi group status dengan benar.
            const messageSecret = crypto.randomBytes(32);
            relayContent = {
                messageContextInfo: { messageSecret },
                groupStatusMessageV2: {
                    message: {
                        ...inner,
                        messageContextInfo: {
                            ...(inner.messageContextInfo || {}),
                            messageSecret
                        }
                    }
                }
            };
        }

        const generated = generateWAMessageFromContent(groupJid, relayContent as any, { userJid });
        const msgId = generated.key.id;

        if (!isText) {
            // Jangan bungkus media sebelum relayMessage. relayMessage membaca
            // mediaType dari message top-level untuk mengisi atribut
            // <enc mediatype="...">. Pembungkusan dilakukan setelahnya lewat
            // patchMessageBeforeSending.
            this.pendingGroupStatus.add(generated.message!);
        }

        // Wajib untuk group status. Tanpa node ini server tetap membalas
        // sukses, tetapi post tidak pernah muncul di HP anggota grup.
        const additionalNodes = [{
            tag: 'meta',
            attrs: {
                is_group_status: 'true',
                origin: 'group_status'
            }
        }];

        const innerMessage = generated.message!.groupStatusMessageV2?.message || generated.message!;
        const innerType = getContentType(innerMessage);
        const innerContextInfo = innerType ? (innerMessage as any)?.[innerType]?.contextInfo : null;
        const wrapperSecret = generated.message!.messageContextInfo?.messageSecret;
        const innerSecret = generated.message!.groupStatusMessageV2?.message?.messageContextInfo?.messageSecret;

        logger.info('[SG] Payload group status siap dikirim', {
            msgId,
            remoteJid: generated.key.remoteJid,
            fromMe: generated.key.fromMe,
            relayMode: isText ? 'wrapped-text' : 'top-level-media+patch',
            wrapperKeys: Object.keys(generated.message!),
            innerType,
            expectedMediatype: isText ? null : this.getMediaTypeForLog(content.type, content.ptt),
            pendingPatch: !isText,
            hasWrapperSecret: isText && Buffer.isBuffer(wrapperSecret),
            hasInnerSecret: isText && Buffer.isBuffer(innerSecret),
            secretMatch: isText && Buffer.isBuffer(wrapperSecret) && Buffer.isBuffer(innerSecret)
                ? wrapperSecret.equals(innerSecret)
                : null,
            isGroupStatus: innerContextInfo?.isGroupStatus ?? null,
            statusSourceType: innerContextInfo?.statusSourceType ?? null,
            attributionTypes: (innerContextInfo?.statusAttributions || []).map((item: any) => item.type),
            additionalNodes
        });

        // Pasang listener sebelum relay agar ack cepat tidak terlewat.
        this.watchAck(sock, msgId);

        const relayResult = await sock.relayMessage(groupJid, generated.message as any, {
            messageId: msgId,
            additionalNodes
        });

        logger.info('[SG] relayMessage selesai', {
            msgId,
            relayResult: relayResult || null
        });

        return generated;
    }

    getMediaBytes(content: any) {
        const media = content?.content?.image || content?.content?.video || content?.content?.audio;
        return Buffer.isBuffer(media) ? media.length : null;
    }

    getMediaTypeForLog(type: any, ptt: any = false) {
        if (type === 'image' || type === 'imageMessage') return 'image';
        if (type === 'video' || type === 'videoMessage') return 'video';
        if (type === 'audio' || type === 'audioMessage') return ptt ? 'ptt' : 'audio';
        return null;
    }

    /**
     * Dipanggil Baileys setelah relayMessage menghitung atribut stanza
     * (termasuk mediatype). Di sini media baru dibungkus groupStatusMessageV2.
     */
    async patchMessageBeforeSending(message: any, _jids?: any) {
        if (!message || !this.pendingGroupStatus.has(message)) {
            return message;
        }

        this.pendingGroupStatus.delete(message);

        const messageSecret = crypto.randomBytes(32);
        const inner = {
            ...message,
            messageContextInfo: {
                ...(message.messageContextInfo || {}),
                messageSecret
            }
        };
        const contentType = getContentType(inner);

        logger.info('[SG] Media dibungkus ke groupStatusMessageV2', {
            innerType: contentType,
            expectedMediatype: this.getMediaTypeForLog(
                contentType,
                Boolean(inner.audioMessage?.ptt)
            ),
            secretMatch: true
        });

        return {
            messageContextInfo: { messageSecret },
            groupStatusMessageV2: { message: inner }
        };
    }

    async getGroupInfo(sock: any, groupJid: any) {
        if (typeof sock.groupMetadata !== 'function') {
            return {
                subject: null,
                participants: null,
                botAdmin: null,
                announce: null,
                isCommunity: null
            };
        }

        try {
            const meta = await sock.groupMetadata(groupJid);
            const meIds = [sock.user?.id, sock.user?.lid]
                .filter(Boolean)
                .map((id: any) => jidNormalizedUser(id));

            const me = (meta.participants || []).find((participant: any) => {
                return [participant.id, participant.lid]
                    .filter(Boolean)
                    .map((id: any) => jidNormalizedUser(id))
                    .some((id: any) => meIds.includes(id));
            });

            return {
                subject: meta.subject || null,
                participants: meta.participants?.length ?? 0,
                botAdmin: me?.admin || null,
                announce: Boolean(meta.announce),
                isCommunity: Boolean(meta.isCommunity)
            };
        } catch (error: any) {
            logger.warn('[SG] Gagal mengambil metadata grup', { error: error.message });
            return {
                subject: null,
                participants: null,
                botAdmin: null,
                announce: null,
                isCommunity: null
            };
        }
    }

    watchAck(sock: any, msgId: any) {
        if (!sock.ws || typeof sock.ws.on !== 'function') {
            logger.warn('[SG] sock.ws tidak tersedia, ACK server tidak bisa dipantau');
            return;
        }

        const eventName = 'CB:ack,class:message';
        const handler = (node: any) => {
            const attrs = node?.attrs || {};
            if (attrs.id !== msgId) return;

            if (attrs.error) {
                logger.error(`[SG] ACK ERROR untuk ${msgId}`, {
                    error: attrs.error,
                    from: attrs.from || null,
                    class: attrs.class || null,
                    phash: attrs.phash || null,
                    attrs
                });
            } else {
                logger.success(`[SG] ACK diterima untuk ${msgId}`, attrs);
            }

            this.clearAckWatcher(sock, msgId);
        };

        const timer = setTimeout(() => {
            logger.warn(`[SG] Tidak ada ACK dalam ${ACK_TIMEOUT_MS / 1000} detik untuk ${msgId}`, {
                kemungkinan: 'stanza terkirim, tetapi server tidak membalas / fitur group status belum aktif'
            });
            this.clearAckWatcher(sock, msgId);
        }, ACK_TIMEOUT_MS);

        this.ackWatchers.set(msgId, { handler, timer, eventName });
        sock.ws.on(eventName, handler);
        logger.info(`[SG] Menunggu ACK server untuk ${msgId} (${ACK_TIMEOUT_MS / 1000} detik)`);
    }

    clearAckWatcher(sock: any, msgId: any) {
        const watcher = this.ackWatchers.get(msgId);
        if (!watcher) return;

        clearTimeout(watcher.timer);

        if (sock.ws && typeof sock.ws.off === 'function') {
            sock.ws.off(watcher.eventName, watcher.handler);
        } else if (sock.ws && typeof sock.ws.removeListener === 'function') {
            sock.ws.removeListener(watcher.eventName, watcher.handler);
        }

        this.ackWatchers.delete(msgId);
    }

    applyGroupStatusContext(inner: any, type: any, authorJid: any) {
        const contentType = getContentType(inner);

        if (!contentType || !inner?.[contentType]) return;

        const item = inner[contentType];
        item.contextInfo = {
            ...(item.contextInfo || {}),
            isGroupStatus: true,
            statusSourceType: STATUS_SOURCE[type],
            statusAttributions: [{
                type: 5, // StatusAttribution.Type.GROUP_STATUS
                groupStatus: { authorJid }
            }]
        };
    }

    extractText(content: any) {
        if (!content) return '';

        if (content.conversation) return content.conversation.trim();
        if (content.extendedTextMessage?.text) return content.extendedTextMessage.text.trim();
        if (content.imageMessage?.caption) return content.imageMessage.caption.trim();
        if (content.videoMessage?.caption) return content.videoMessage.caption.trim();

        return '';
    }

    getUsageText() {
        return [
            '*CARA PAKAI /tosg*',
            '',
            '• `/tosg <teks>` — story teks',
            '• Kirim gambar/video dengan caption `/tosg [caption]`',
            '• Reply gambar/video/teks lalu kirim `/tosg [caption]`',
            '',
            'Story akan tampil di tab status grup ini selama 24 jam.'
        ].join('\n');
    }
}

export default new GroupStatusCommand();
