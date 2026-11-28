import type { Msg, Sock, CommandDefinition } from '../types';
import logger from '../utils/logger';
import helpers from '../utils/helpers';
import catalog from '../utils/commandCatalog';
import pendingActions from '../utils/pendingActions';
import askCommand from './ask';
import {
  FALLBACK_PROVINCES,
  cleanProvinceInput,
  displayProvinceName,
  findRegionProvince,
  formatProvinceList,
  normalizeProvinceName,
  resolveProvince,
  type ProvinceEntry
} from '../utils/bbmProvince';

const DEFAULT_PROVINCE = 'di-yogyakarta';
const PROVINCE_URL = 'https://nasgunawann.github.io/bensin-api/v1/provinsi';
const INDEX_URL = 'https://nasgunawann.github.io/bensin-api/v1/index.json';
const INDEX_TTL_MS = 6 * 60 * 60 * 1000;
const AI_CACHE_TTL_MS = 10 * 60 * 1000;
const AI_COOLDOWN_MS = 5 * 1000;

interface ProvinceSuggestion {
  slug: string;
  name: string;
  region?: string;
  level?: string;
}

type BbmResolution =
  | { kind: 'province'; slug: string; name: string; matchedBy: 'alias' | 'exact' | 'fuzzy' }
  | { kind: 'region'; slug: string; name: string; region: string; level: string };

class BbmCommand {
  commands: CommandDefinition[];
  provinceCache: { data: ProvinceEntry[]; expiresAt: number } | null;
  aiSuggestionCache: Map<string, { value: ProvinceSuggestion | null; expiresAt: number }>;
  aiCooldown: Map<string, number>;

  constructor() {
    this.commands = [
      {
        name: 'bbm',
        method: 'execute',
        description: 'Cek Harga BBM per Provinsi'
      }
    ];

    this.provinceCache = null;
    this.aiSuggestionCache = new Map();
    this.aiCooldown = new Map();
  }

  /**
   * Daftar provinsi dari index API, di-cache supaya tidak fetch tiap command.
   */
  async getProvinces(): Promise<ProvinceEntry[]> {
    if (this.provinceCache && this.provinceCache.expiresAt > Date.now()) {
      return this.provinceCache.data;
    }

    try {
      const response = await fetch(INDEX_URL, {
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) {
        throw new Error(`Index API returned ${response.status}`);
      }

      const data: any = await response.json();
      const list: ProvinceEntry[] = Object.entries(data?.provinsi || {}).map(
        ([slug, value]: [string, any]) => ({
          slug: String(value?.slug || slug),
          name: String(value?.name || slug)
        })
      );

      if (list.length === 0) {
        throw new Error('Index API returned an empty province list');
      }

      this.provinceCache = {
        data: list,
        expiresAt: Date.now() + INDEX_TTL_MS
      };

      return list;
    } catch (error: any) {
      logger.warn(`Gagal mengambil daftar provinsi BBM: ${error.message}`);
      return FALLBACK_PROVINCES;
    }
  }

  getRawInput(messageBody: any = ''): string {
    return String(messageBody || '').replace(/^\/bbm\b/i, '').trim();
  }

  isListRequest(raw: string): boolean {
    const norm = String(raw || '')
      .toLowerCase()
      .replace(/[^a-z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const isExactList = [
      'daftar', 'list', 'semua', 'provinsi',
      'daftar provinsi', 'list provinsi', 'semua provinsi'
    ].includes(norm);

    if (isExactList) return true;

    return /\b(daftar|list|semua)\b/.test(norm) && /\b(provinsi|bbm)\b/.test(norm);
  }

  /**
   * Urutan resolusi: provinsi (alias/exact/fuzzy) dulu, lalu kabupaten/kota.
   */
  resolveInput(input: string, provinces: ProvinceEntry[]): BbmResolution | null {
    const province = resolveProvince(input, provinces);
    if (province) {
      return {
        kind: 'province',
        slug: province.slug,
        name: province.name,
        matchedBy: province.matchedBy
      };
    }

    const region = findRegionProvince(input);
    if (region) {
      const found = provinces.find((item) => item.slug === region.slug);
      return {
        kind: 'region',
        slug: region.slug,
        name: found ? displayProvinceName(found.name) : region.region,
        region: region.region,
        level: region.level
      };
    }

    return null;
  }

  async fetchProvince(slug: string): Promise<any> {
    const response = await fetch(
      `${PROVINCE_URL}/${encodeURIComponent(slug)}.json`,
      {
        signal: AbortSignal.timeout(10000)
      }
    );

    if (!response.ok) {
      const error: any = new Error(`Fuel API returned ${response.status}`);
      error.status = response.status;
      throw error;
    }

    const data: any = await response.json();
    if (!data?.province || !Array.isArray(data.products)) {
      throw new Error('Fuel API returned an invalid response');
    }

    return data;
  }

  formatResponse(data: any): string {
    const updatedAt = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(new Date(data.pertamina_updated_at));

    const products = data.products.map(
      ({ product, price_rupiah: price }: any) =>
        `- *${product}*: ${
          typeof price === 'number'
            ? `Rp${new Intl.NumberFormat('id-ID').format(price)}`
            : 'Tidak tersedia'
        }`
    );

    return `*Harga BBM Pertamina*\n*${data.province}*\nDiperbarui: ${updatedAt}\n\n${products.join('\n')}\n\n_Sumber: bensin-api_`;
  }

  async execute(msg: Msg, sock: Sock, messageBody: string) {
    try {
      await helpers.reactCommandReceived(sock, msg);
      await helpers.reactProcessing(sock, msg);

      const raw = this.getRawInput(messageBody);
      const provinces = await this.getProvinces();

      if (this.isListRequest(raw)) {
        await helpers.replyWithTyping(sock, msg, formatProvinceList(provinces), 1500);
        await helpers.reactSuccess(sock, msg);
        return;
      }

      const input = raw && cleanProvinceInput(raw) ? raw : DEFAULT_PROVINCE;
      const resolution = this.resolveInput(input, provinces);
      let failedSlug = '';

      if (resolution?.kind === 'region') {
        await this.sendSuggestion(msg, sock, input, {
          slug: resolution.slug,
          name: resolution.name,
          region: resolution.region,
          level: resolution.level
        });
        return;
      }

      if (resolution?.kind === 'province') {
        if (resolution.matchedBy === 'fuzzy') {
          await this.sendSuggestion(msg, sock, input, {
            slug: resolution.slug,
            name: resolution.name,
            level: 'provinsi'
          });
          return;
        }

        try {
          const data = await this.fetchProvince(resolution.slug);
          await helpers.replyWithTyping(sock, msg, this.formatResponse(data), 1200);
          await helpers.reactSuccess(sock, msg);
          logger.info(`Harga BBM berhasil diambil untuk ${data.province}`);
          return;
        } catch (error: any) {
          if (error.status !== 404) throw error;
          failedSlug = resolution.slug;
          logger.warn(`Provinsi BBM ${resolution.slug} tidak ditemukan di API`);
        }
      }

      await this.handleNotFound(msg, sock, input, provinces, failedSlug);
    } catch (error: any) {
      logger.error('Error in /bbm:', error);
      await helpers.reactError(sock, msg);
      await helpers.replyWithTyping(sock, msg, 'Gagal mengambil harga BBM. Coba lagi nanti.');
    }
  }

  async handleNotFound(
    msg: Msg,
    sock: Sock,
    input: string,
    provinces: ProvinceEntry[],
    excludeSlug = ''
  ): Promise<void> {
    const suggestion = await this.getAiSuggestion(input, provinces, msg, excludeSlug);

    if (suggestion) {
      await this.sendSuggestion(msg, sock, input, suggestion);
      return;
    }

    await helpers.reactError(sock, msg);
    await helpers.replyWithTyping(sock, msg, this.buildNotFoundMessage(input));
  }

  /**
   * Minta rekomendasi provinsi ke AI. Hasil valid dan tidak valid di-cache
   * sebentar supaya input yang sama tidak memanggil AI berulang kali.
   */
  async getAiSuggestion(
    input: string,
    provinces: ProvinceEntry[],
    msg: Msg,
    excludeSlug = ''
  ): Promise<ProvinceSuggestion | null> {
    if (!input || !askCommand.hasAiConfig()) return null;

    const cacheKey = normalizeProvinceName(input);
    const cached = this.aiSuggestionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      if (excludeSlug && cached.value?.slug === excludeSlug) return null;
      return cached.value;
    }

    const chatId = msg.key.remoteJid;
    const lastCall = this.aiCooldown.get(chatId) || 0;
    if (Date.now() - lastCall < AI_COOLDOWN_MS) {
      return null;
    }
    this.aiCooldown.set(chatId, Date.now());

    try {
      const provinceListText = provinces
        .map((province) => `- ${province.slug}: ${displayProvinceName(province.name)}`)
        .join('\n');

      const result = await askCommand.suggestBbmProvince(input, provinceListText);

      // null = AI gagal/parse gagal, jangan cache supaya bisa dicoba lagi.
      if (!result) return null;

      if (!result.province) {
        this.aiSuggestionCache.set(cacheKey, {
          value: null,
          expiresAt: Date.now() + AI_CACHE_TTL_MS
        });
        return null;
      }

      const province = provinces.find((item) => item.slug === result.province)
        || provinces.find((item) =>
          normalizeProvinceName(item.name) === normalizeProvinceName(result.province)
        );

      if (!province) {
        this.aiSuggestionCache.set(cacheKey, {
          value: null,
          expiresAt: Date.now() + AI_CACHE_TTL_MS
        });
        return null;
      }

      if (excludeSlug && province.slug === excludeSlug) {
        return null;
      }

      const suggestion: ProvinceSuggestion = {
        slug: province.slug,
        name: displayProvinceName(province.name),
        region: result.region,
        level: result.level
      };

      this.aiSuggestionCache.set(cacheKey, {
        value: suggestion,
        expiresAt: Date.now() + AI_CACHE_TTL_MS
      });

      if (this.aiSuggestionCache.size > 200) {
        const now = Date.now();
        for (const [key, item] of this.aiSuggestionCache.entries()) {
          if (item.expiresAt <= now) this.aiSuggestionCache.delete(key);
        }
      }

      logger.info(`AI merekomendasikan provinsi BBM: ${input} -> ${province.slug}`);
      return suggestion;
    } catch (error: any) {
      logger.warn(`AI rekomendasi provinsi BBM gagal: ${error.message}`);
      return null;
    }
  }

  async sendSuggestion(
    msg: Msg,
    sock: Sock,
    input: string,
    suggestion: ProvinceSuggestion
  ): Promise<void> {
    const level = String(suggestion.level || '').toLowerCase();
    const isRegion = ['kabupaten', 'kota', 'kecamatan', 'kelurahan', 'desa', 'wilayah'].includes(level);
    const regionName = suggestion.region || input;

    let text: string;

    if (isRegion) {
      text = [
        `Sepertinya *${regionName}* itu ${level} di *${suggestion.name}*.`,
        'Fitur /bbm hanya tersedia per provinsi, bukan per kabupaten/kota.',
        '',
        'Mungkin maksudmu:',
        `/bbm ${suggestion.name}`,
        '',
        'Balas *ya* untuk saya jalankan.'
      ].join('\n');
    } else {
      text = [
        `Provinsi *${input}* tidak ditemukan. Mungkin maksudmu *${suggestion.name}*?`,
        '',
        `/bbm ${suggestion.name}`,
        '',
        'Balas *ya* untuk saya jalankan.'
      ].join('\n');
    }

    await helpers.reactError(sock, msg);
    await this.setPendingSuggestion(msg, sock, suggestion.name);
    await helpers.replyWithTyping(sock, msg, text);
  }

  /**
   * Simpan saran supaya balasan "ya" bisa menjalankan /bbm <provinsi>.
   */
  async setPendingSuggestion(msg: Msg, sock: Sock, provinceName: string): Promise<void> {
    const commandDef = catalog.findCommand('bbm');
    if (!commandDef) return;

    const chatId = msg.key.remoteJid;
    const isGroup = chatId.endsWith('@g.us');
    const senderNumber = await helpers.resolveSenderNumber(sock, msg);
    const senderId = senderNumber
      || (isGroup ? msg.key.participant : chatId)
      || chatId;

    pendingActions.set(chatId, senderId, {
      stage: 'confirm',
      command: 'bbm',
      commandDef,
      args: provinceName,
      originalMsg: msg,
      options: null
    });
  }

  buildNotFoundMessage(input: string): string {
    const lines = [
      input
        ? `Provinsi *${input}* tidak ditemukan.`
        : 'Provinsi tidak ditemukan.',
      '',
      'Coba: /bbm Jawa Barat, /bbm DI Yogyakarta, /bbm Jawa Timur.',
      'Ketik /bbm daftar untuk melihat semua provinsi.'
    ];

    return lines.join('\n');
  }
}

export default new BbmCommand();
