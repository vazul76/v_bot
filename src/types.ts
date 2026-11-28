import type {
    WASocket,
    WAMessage,
    WAMessageKey,
    AnyMessageContent,
    MiscMessageGenerationOptions,
    proto
} from '@whiskeysockets/baileys';

/** Socket Baileys yang sudah terhubung. */
export type Sock = WASocket;

/**
 * Pesan WhatsApp dengan remoteJid yang sudah dipastikan ada.
 * Dipakai supaya pemanggilan sendMessage tidak perlu non-null assertion
 * di hampir setiap command.
 */
export type Msg = Omit<WAMessage, 'key'> & {
    key: WAMessageKey & {
        remoteJid: string;
        id: string;
    };
};

export type MessageContent = AnyMessageContent;
export type SendOptions = MiscMessageGenerationOptions;

export interface QuotedMessage {
    message: proto.IMessage;
    sender?: string;
    id?: string;
}

export interface CommandDefinition {
    name: string;
    method: string;
    description: string;
}

export interface CommandModule {
    commands: CommandDefinition[];
    [key: string]: any;
}

export interface RegisteredCommand {
    module: CommandModule;
    method: string;
    description: string;
}

export interface CatalogScope {
    includePrivate: boolean;
    isGroup: boolean;
    isAdmin: boolean;
}

export interface ConversationContext {
    chatId: string;
    senderId: string;
    isGroup: boolean;
    isAdmin: boolean;
    scope: CatalogScope;
}

export interface CatalogCommandArg {
    name: string;
    required?: boolean;
    type?: string;
    maxLength?: number;
    [key: string]: any;
}

export interface CatalogCommand {
    name: string;
    aliases?: string[];
    description: string;
    usage?: string;
    category: string;
    public: boolean;
    adminOnly?: boolean;
    dangerous?: boolean;
    requiresMedia?: boolean;
    optionalMedia?: boolean;
    mediaTypes?: string[];
    intentGroup?: string;
    keywords?: string[];
    args?: CatalogCommandArg[];
    examples?: string[];
    urlHosts?: string[];
    [key: string]: any;
}

export interface PendingAction {
    stage?: string;
    command?: string | null;
    commandDef?: CatalogCommand | null;
    args?: string;
    options?: any[] | null;
    originalMsg?: Msg;
    chatId?: string;
    senderId?: string;
    createdAt?: number;
    expiresAt?: number;
    [key: string]: any;
}

export interface MediaInfo {
    type: string;
    mimetype?: string;
    caption?: string;
    buffer?: Buffer;
    [key: string]: any;
}

export interface MatkulEntry {
    [key: string]: any;
}

export interface NewsItem {
    title?: string;
    link?: string;
    [key: string]: any;
}

export interface CommandResult {
    [key: string]: any;
}
