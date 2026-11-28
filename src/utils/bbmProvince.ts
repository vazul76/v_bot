/**
 * Resolusi wilayah untuk command /bbm.
 *
 * API bensin-api hanya menyediakan data per provinsi. File ini membantu:
 * - mencocokkan nama provinsi (alias, typo ringan, singkatan)
 * - mendeteksi nama kabupaten/kota yang umum agar bisa diarahkan ke provinsinya
 */

import intent from './commandIntent';

export interface ProvinceEntry {
    slug: string;
    name: string;
}

export interface ProvinceResolution {
    slug: string;
    name: string;
    matchedBy: 'alias' | 'exact' | 'fuzzy';
}

export interface RegionMatch {
    slug: string;
    region: string;
    level: string;
}

/**
 * Daftar cadangan kalau index API gagal diambil.
 * Urutan dan nama mengikuti https://nasgunawann.github.io/bensin-api/v1/index.json
 */
export const FALLBACK_PROVINCES: ProvinceEntry[] = [
    { slug: 'aceh', name: 'Prov. Aceh' },
    { slug: 'free-trade-zone-ftz-sabang', name: 'Free Trade Zone (FTZ) Sabang' },
    { slug: 'sumatera-utara', name: 'Prov. Sumatera Utara' },
    { slug: 'sumatera-barat', name: 'Prov. Sumatera Barat' },
    { slug: 'riau', name: 'Prov. Riau' },
    { slug: 'kepulauan-riau', name: 'Prov. Kepulauan Riau' },
    { slug: 'free-trade-zone-ftz-batam', name: 'Free Trade Zone (FTZ) Batam' },
    { slug: 'jambi', name: 'Prov. Jambi' },
    { slug: 'bengkulu', name: 'Prov. Bengkulu' },
    { slug: 'sumatera-selatan', name: 'Prov. Sumatera Selatan' },
    { slug: 'bangka-belitung', name: 'Prov. Bangka-Belitung' },
    { slug: 'lampung', name: 'Prov. Lampung' },
    { slug: 'dki-jakarta', name: 'Prov. DKI Jakarta' },
    { slug: 'banten', name: 'Prov. Banten' },
    { slug: 'jawa-barat', name: 'Prov. Jawa Barat' },
    { slug: 'jawa-tengah', name: 'Prov. Jawa Tengah' },
    { slug: 'di-yogyakarta', name: 'Prov. DI Yogyakarta' },
    { slug: 'jawa-timur', name: 'Prov. Jawa Timur' },
    { slug: 'bali', name: 'Prov. Bali' },
    { slug: 'nusa-tenggara-barat', name: 'Prov. Nusa Tenggara Barat' },
    { slug: 'nusa-tenggara-timur', name: 'Prov. Nusa Tenggara Timur' },
    { slug: 'kalimantan-barat', name: 'Prov. Kalimantan Barat' },
    { slug: 'kalimantan-tengah', name: 'Prov. Kalimantan Tengah' },
    { slug: 'kalimantan-selatan', name: 'Prov. Kalimantan Selatan' },
    { slug: 'kalimantan-timur', name: 'Prov. Kalimantan Timur' },
    { slug: 'kalimantan-utara', name: 'Prov. Kalimantan Utara' },
    { slug: 'sulawesi-utara', name: 'Prov. Sulawesi Utara' },
    { slug: 'gorontalo', name: 'Prov. Gorontalo' },
    { slug: 'sulawesi-tengah', name: 'Prov. Sulawesi Tengah' },
    { slug: 'sulawesi-tenggara', name: 'Prov. Sulawesi Tenggara' },
    { slug: 'sulawesi-selatan', name: 'Prov. Sulawesi Selatan' },
    { slug: 'sulawesi-barat', name: 'Prov. Sulawesi Barat' },
    { slug: 'maluku', name: 'Prov. Maluku' },
    { slug: 'maluku-utara', name: 'Prov. Maluku Utara' },
    { slug: 'papua', name: 'Prov. Papua' },
    { slug: 'papua-barat', name: 'Prov. Papua Barat' },
    { slug: 'papua-selatan', name: 'Prov. Papua Selatan' },
    { slug: 'papua-pegunungan', name: 'Prov. Papua Pegunungan' },
    { slug: 'papua-tengah', name: 'Prov. Papua Tengah' },
    { slug: 'papua-barat-daya', name: 'Prov. Papua Barat Daya' }
];

/**
 * Alias nama provinsi. Key sudah dinormalisasi (huruf kecil, tanpa tanda baca).
 */
const PROVINCE_ALIASES: Record<string, string> = {
    aceh: 'aceh',
    'nanggroe aceh darussalam': 'aceh',
    nad: 'aceh',

    'sumatera utara': 'sumatera-utara',
    'sumatra utara': 'sumatera-utara',
    sumut: 'sumatera-utara',

    'sumatera barat': 'sumatera-barat',
    'sumatra barat': 'sumatera-barat',
    sumbar: 'sumatera-barat',

    riau: 'riau',
    'kepulauan riau': 'kepulauan-riau',
    kepri: 'kepulauan-riau',

    jambi: 'jambi',
    bengkulu: 'bengkulu',

    'sumatera selatan': 'sumatera-selatan',
    'sumatra selatan': 'sumatera-selatan',
    sumsel: 'sumatera-selatan',

    'bangka belitung': 'bangka-belitung',
    babel: 'bangka-belitung',

    lampung: 'lampung',

    'dki jakarta': 'dki-jakarta',
    jakarta: 'dki-jakarta',
    dki: 'dki-jakarta',
    'jakarta raya': 'dki-jakarta',

    banten: 'banten',

    'jawa barat': 'jawa-barat',
    jabar: 'jawa-barat',

    'jawa tengah': 'jawa-tengah',
    jateng: 'jawa-tengah',

    'di yogyakarta': 'di-yogyakarta',
    'daerah istimewa yogyakarta': 'di-yogyakarta',
    yogyakarta: 'di-yogyakarta',
    jogja: 'di-yogyakarta',
    jogjakarta: 'di-yogyakarta',
    yogya: 'di-yogyakarta',
    diy: 'di-yogyakarta',

    'jawa timur': 'jawa-timur',
    jatim: 'jawa-timur',

    bali: 'bali',

    'nusa tenggara barat': 'nusa-tenggara-barat',
    ntb: 'nusa-tenggara-barat',

    'nusa tenggara timur': 'nusa-tenggara-timur',
    ntt: 'nusa-tenggara-timur',

    'kalimantan barat': 'kalimantan-barat',
    kalbar: 'kalimantan-barat',

    'kalimantan tengah': 'kalimantan-tengah',
    kalteng: 'kalimantan-tengah',

    'kalimantan selatan': 'kalimantan-selatan',
    kalsel: 'kalimantan-selatan',

    'kalimantan timur': 'kalimantan-timur',
    kaltim: 'kalimantan-timur',

    'kalimantan utara': 'kalimantan-utara',
    kaltara: 'kalimantan-utara',

    'sulawesi utara': 'sulawesi-utara',
    sulut: 'sulawesi-utara',

    gorontalo: 'gorontalo',

    'sulawesi tengah': 'sulawesi-tengah',
    sulteng: 'sulawesi-tengah',

    'sulawesi tenggara': 'sulawesi-tenggara',
    sultra: 'sulawesi-tenggara',

    'sulawesi selatan': 'sulawesi-selatan',
    sulsel: 'sulawesi-selatan',

    'sulawesi barat': 'sulawesi-barat',
    sulbar: 'sulawesi-barat',

    maluku: 'maluku',

    'maluku utara': 'maluku-utara',
    malut: 'maluku-utara',

    papua: 'papua',
    'papua barat': 'papua-barat',
    'papua selatan': 'papua-selatan',
    'papua pegunungan': 'papua-pegunungan',
    'papua tengah': 'papua-tengah',
    'papua barat daya': 'papua-barat-daya',

    'free trade zone ftz sabang': 'free-trade-zone-ftz-sabang',
    'free trade zone sabang': 'free-trade-zone-ftz-sabang',
    'ftz sabang': 'free-trade-zone-ftz-sabang',
    sabang: 'free-trade-zone-ftz-sabang',

    'free trade zone ftz batam': 'free-trade-zone-ftz-batam',
    'free trade zone batam': 'free-trade-zone-ftz-batam',
    'ftz batam': 'free-trade-zone-ftz-batam',
    batam: 'free-trade-zone-ftz-batam'
};

/**
 * Peta kabupaten/kota umum -> provinsi.
 * Dipakai sebagai fallback lokal sebelum memanggil AI.
 */
const REGION_MAP: Record<string, RegionMatch> = {
    // DI Yogyakarta
    sleman: { slug: 'di-yogyakarta', region: 'Sleman', level: 'kabupaten' },
    bantul: { slug: 'di-yogyakarta', region: 'Bantul', level: 'kabupaten' },
    'kulon progo': { slug: 'di-yogyakarta', region: 'Kulon Progo', level: 'kabupaten' },
    gunungkidul: { slug: 'di-yogyakarta', region: 'Gunungkidul', level: 'kabupaten' },
    'gunung kidul': { slug: 'di-yogyakarta', region: 'Gunungkidul', level: 'kabupaten' },
    'kota yogyakarta': { slug: 'di-yogyakarta', region: 'Kota Yogyakarta', level: 'kota' },

    // Jawa Barat
    bandung: { slug: 'jawa-barat', region: 'Bandung', level: 'kota' },
    bekasi: { slug: 'jawa-barat', region: 'Bekasi', level: 'kota' },
    bogor: { slug: 'jawa-barat', region: 'Bogor', level: 'kota' },
    depok: { slug: 'jawa-barat', region: 'Depok', level: 'kota' },
    cimahi: { slug: 'jawa-barat', region: 'Cimahi', level: 'kota' },
    cirebon: { slug: 'jawa-barat', region: 'Cirebon', level: 'kota' },
    tasikmalaya: { slug: 'jawa-barat', region: 'Tasikmalaya', level: 'kota' },
    sukabumi: { slug: 'jawa-barat', region: 'Sukabumi', level: 'kota' },
    garut: { slug: 'jawa-barat', region: 'Garut', level: 'kabupaten' },
    karawang: { slug: 'jawa-barat', region: 'Karawang', level: 'kabupaten' },
    'bandung barat': { slug: 'jawa-barat', region: 'Bandung Barat', level: 'kabupaten' },

    // Jawa Tengah
    semarang: { slug: 'jawa-tengah', region: 'Semarang', level: 'kota' },
    solo: { slug: 'jawa-tengah', region: 'Solo', level: 'kota' },
    surakarta: { slug: 'jawa-tengah', region: 'Surakarta', level: 'kota' },
    magelang: { slug: 'jawa-tengah', region: 'Magelang', level: 'kota' },
    salatiga: { slug: 'jawa-tengah', region: 'Salatiga', level: 'kota' },
    pekalongan: { slug: 'jawa-tengah', region: 'Pekalongan', level: 'kota' },
    tegal: { slug: 'jawa-tengah', region: 'Tegal', level: 'kota' },
    purwokerto: { slug: 'jawa-tengah', region: 'Purwokerto', level: 'kota' },
    klaten: { slug: 'jawa-tengah', region: 'Klaten', level: 'kabupaten' },
    kebumen: { slug: 'jawa-tengah', region: 'Kebumen', level: 'kabupaten' },
    cilacap: { slug: 'jawa-tengah', region: 'Cilacap', level: 'kabupaten' },
    kudus: { slug: 'jawa-tengah', region: 'Kudus', level: 'kabupaten' },

    // Jawa Timur
    surabaya: { slug: 'jawa-timur', region: 'Surabaya', level: 'kota' },
    malang: { slug: 'jawa-timur', region: 'Malang', level: 'kota' },
    kediri: { slug: 'jawa-timur', region: 'Kediri', level: 'kota' },
    madiun: { slug: 'jawa-timur', region: 'Madiun', level: 'kota' },
    mojokerto: { slug: 'jawa-timur', region: 'Mojokerto', level: 'kota' },
    pasuruan: { slug: 'jawa-timur', region: 'Pasuruan', level: 'kota' },
    probolinggo: { slug: 'jawa-timur', region: 'Probolinggo', level: 'kota' },
    blitar: { slug: 'jawa-timur', region: 'Blitar', level: 'kota' },
    jember: { slug: 'jawa-timur', region: 'Jember', level: 'kabupaten' },
    banyuwangi: { slug: 'jawa-timur', region: 'Banyuwangi', level: 'kabupaten' },
    sidoarjo: { slug: 'jawa-timur', region: 'Sidoarjo', level: 'kabupaten' },
    gresik: { slug: 'jawa-timur', region: 'Gresik', level: 'kabupaten' },

    // Bali & Nusa Tenggara
    denpasar: { slug: 'bali', region: 'Denpasar', level: 'kota' },
    badung: { slug: 'bali', region: 'Badung', level: 'kabupaten' },
    gianyar: { slug: 'bali', region: 'Gianyar', level: 'kabupaten' },
    tabanan: { slug: 'bali', region: 'Tabanan', level: 'kabupaten' },
    buleleng: { slug: 'bali', region: 'Buleleng', level: 'kabupaten' },
    mataram: { slug: 'nusa-tenggara-barat', region: 'Mataram', level: 'kota' },
    kupang: { slug: 'nusa-tenggara-timur', region: 'Kupang', level: 'kota' },

    // Sumatera
    medan: { slug: 'sumatera-utara', region: 'Medan', level: 'kota' },
    'pematang siantar': { slug: 'sumatera-utara', region: 'Pematang Siantar', level: 'kota' },
    binjai: { slug: 'sumatera-utara', region: 'Binjai', level: 'kota' },
    padang: { slug: 'sumatera-barat', region: 'Padang', level: 'kota' },
    bukittinggi: { slug: 'sumatera-barat', region: 'Bukittinggi', level: 'kota' },
    pekanbaru: { slug: 'riau', region: 'Pekanbaru', level: 'kota' },
    dumai: { slug: 'riau', region: 'Dumai', level: 'kota' },
    palembang: { slug: 'sumatera-selatan', region: 'Palembang', level: 'kota' },
    'bandar lampung': { slug: 'lampung', region: 'Bandar Lampung', level: 'kota' },
    'pangkal pinang': { slug: 'bangka-belitung', region: 'Pangkal Pinang', level: 'kota' },
    'tanjung pinang': { slug: 'kepulauan-riau', region: 'Tanjung Pinang', level: 'kota' },

    // Kalimantan
    pontianak: { slug: 'kalimantan-barat', region: 'Pontianak', level: 'kota' },
    singkawang: { slug: 'kalimantan-barat', region: 'Singkawang', level: 'kota' },
    banjarmasin: { slug: 'kalimantan-selatan', region: 'Banjarmasin', level: 'kota' },
    banjarbaru: { slug: 'kalimantan-selatan', region: 'Banjarbaru', level: 'kota' },
    palangkaraya: { slug: 'kalimantan-tengah', region: 'Palangkaraya', level: 'kota' },
    samarinda: { slug: 'kalimantan-timur', region: 'Samarinda', level: 'kota' },
    balikpapan: { slug: 'kalimantan-timur', region: 'Balikpapan', level: 'kota' },
    bontang: { slug: 'kalimantan-timur', region: 'Bontang', level: 'kota' },
    tarakan: { slug: 'kalimantan-utara', region: 'Tarakan', level: 'kota' },
    'tanjung selor': { slug: 'kalimantan-utara', region: 'Tanjung Selor', level: 'wilayah' },

    // Sulawesi
    makassar: { slug: 'sulawesi-selatan', region: 'Makassar', level: 'kota' },
    parepare: { slug: 'sulawesi-selatan', region: 'Parepare', level: 'kota' },
    palopo: { slug: 'sulawesi-selatan', region: 'Palopo', level: 'kota' },
    manado: { slug: 'sulawesi-utara', region: 'Manado', level: 'kota' },
    bitung: { slug: 'sulawesi-utara', region: 'Bitung', level: 'kota' },
    palu: { slug: 'sulawesi-tengah', region: 'Palu', level: 'kota' },
    kendari: { slug: 'sulawesi-tenggara', region: 'Kendari', level: 'kota' },
    baubau: { slug: 'sulawesi-tenggara', region: 'Baubau', level: 'kota' },
    mamuju: { slug: 'sulawesi-barat', region: 'Mamuju', level: 'kabupaten' },
    gorontalo: { slug: 'gorontalo', region: 'Gorontalo', level: 'kota' },

    // Maluku & Papua
    ambon: { slug: 'maluku', region: 'Ambon', level: 'kota' },
    tual: { slug: 'maluku', region: 'Tual', level: 'kota' },
    ternate: { slug: 'maluku-utara', region: 'Ternate', level: 'kota' },
    sofifi: { slug: 'maluku-utara', region: 'Sofifi', level: 'kota' },
    jayapura: { slug: 'papua', region: 'Jayapura', level: 'kota' },
    merauke: { slug: 'papua-selatan', region: 'Merauke', level: 'kabupaten' },
    timika: { slug: 'papua-tengah', region: 'Timika', level: 'kabupaten' },
    wamena: { slug: 'papua-pegunungan', region: 'Wamena', level: 'kabupaten' },
    manokwari: { slug: 'papua-barat', region: 'Manokwari', level: 'kabupaten' },
    sorong: { slug: 'papua-barat-daya', region: 'Sorong', level: 'kota' }
};

function isOneTransposition(a: string, b: string): boolean {
    if (a.length !== b.length || a.length < 4) return false;

    const diffs: number[] = [];
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) diffs.push(i);
        if (diffs.length > 2) return false;
    }

    return diffs.length === 2 &&
        a[diffs[0]] === b[diffs[1]] &&
        a[diffs[1]] === b[diffs[0]];
}

/**
 * Normalisasi nama provinsi: huruf kecil, tanpa tanda baca, tanpa awalan "Prov.".
 */
export function normalizeProvinceName(text: any): string {
    return intent
        .normalize(text)
        .replace(/^(?:provinsi|propinsi|prov)\s+/, '')
        .replace(/\s+(?:provinsi|propinsi|prov)$/, '')
        .trim();
}

/**
 * Bersihkan input user sebelum dicocokkan ke nama provinsi.
 */
export function cleanProvinceInput(text: any): string {
    let value = String(text || '').trim();

    value = value.replace(/^\/bbm\b/i, '').trim();
    value = value.replace(
        /^(?:harga|cek|lihat|info)\s+(?:bbm|bensin|pertalite|pertamax|solar|pertamina)\s*/i,
        ''
    );
    value = value.replace(/^(?:harga|cek|lihat|info)\s+/i, '');
    value = value.replace(/^(?:provinsi|propinsi|prov)\.?\s+/i, '');
    value = value.replace(/^(?:di|untuk|wilayah)\s+/i, '');
    value = value.replace(/^(?:hari ini|terbaru|sekarang)\s+/i, '');
    value = value.replace(/\s+(?:hari ini|terbaru|sekarang)$/i, '');

    return normalizeProvinceName(value);
}

/**
 * Nama provinsi untuk ditampilkan (tanpa "Prov.").
 */
export function displayProvinceName(name: any): string {
    return String(name || '')
        .replace(/^prov(?:insi)?\.?\s+/i, '')
        .trim();
}

/**
 * Cocokkan input ke salah satu provinsi yang didukung.
 * Urutan: alias -> exact -> fuzzy typo ringan.
 */
export function resolveProvince(
    input: any,
    provinces: ProvinceEntry[] = FALLBACK_PROVINCES
): ProvinceResolution | null {
    const query = cleanProvinceInput(input);
    if (!query) return null;

    const pool = provinces.length > 0 ? provinces : FALLBACK_PROVINCES;

    const aliasSlug = PROVINCE_ALIASES[query];
    if (aliasSlug) {
        const found = pool.find((province) => province.slug === aliasSlug)
            || FALLBACK_PROVINCES.find((province) => province.slug === aliasSlug);

        if (found) {
            return {
                slug: found.slug,
                name: displayProvinceName(found.name),
                matchedBy: 'alias'
            };
        }
    }

    for (const province of pool) {
        const candidates = [
            normalizeProvinceName(province.name),
            normalizeProvinceName(province.slug)
        ];

        if (candidates.includes(query)) {
            return {
                slug: province.slug,
                name: displayProvinceName(province.name),
                matchedBy: 'exact'
            };
        }
    }

    if (query.length < 4) return null;

    const scored = pool
        .map((province) => {
            const candidates = Array.from(new Set([
                normalizeProvinceName(province.name),
                normalizeProvinceName(province.slug)
            ])).filter(Boolean);

            let distance = Number.POSITIVE_INFINITY;

            for (const candidate of candidates) {
                const effective = isOneTransposition(query, candidate)
                    ? 1
                    : intent.levenshtein(query, candidate);

                if (effective < distance) distance = effective;
            }

            return { province, distance };
        })
        .sort((a, b) => a.distance - b.distance);

    const best = scored[0];
    const second = scored[1];
    if (!best) return null;

    const maxDistance = query.length >= 10 ? 2 : 1;
    const isUnique = !second || best.distance < second.distance;

    if (best.distance <= maxDistance && isUnique) {
        return {
            slug: best.province.slug,
            name: displayProvinceName(best.province.name),
            matchedBy: 'fuzzy'
        };
    }

    return null;
}

/**
 * Deteksi kabupaten/kota umum dari peta lokal.
 */
export function findRegionProvince(input: any): RegionMatch | null {
    const query = cleanProvinceInput(input);
    if (!query) return null;

    const direct = REGION_MAP[query];
    if (direct) return direct;

    const withoutPrefix = query
        .replace(/^(?:kabupaten|kab|kota)\s+/, '')
        .trim();

    if (withoutPrefix && withoutPrefix !== query) {
        const match = REGION_MAP[withoutPrefix];
        if (match) return match;
    }

    // Fallback: cari nama wilayah yang dikenal di dalam kalimat,
    // mis. "sleman di yogyakarta".
    for (const token of query.split(' ').filter(Boolean)) {
        const match = REGION_MAP[token];
        if (match) return match;
    }

    return null;
}

/**
 * Teks daftar provinsi yang didukung.
 */
export function formatProvinceList(provinces: ProvinceEntry[] = FALLBACK_PROVINCES): string {
    const pool = provinces.length > 0 ? provinces : FALLBACK_PROVINCES;

    const names = pool
        .map((province) => displayProvinceName(province.name))
        .sort((a, b) => a.localeCompare(b, 'id'));

    const lines = names.map((name, index) => `${index + 1}. ${name}`);

    return [
        `Daftar provinsi yang didukung (${names.length}):`,
        '',
        ...lines,
        '',
        'Ketik /bbm <nama provinsi>, contoh: /bbm Jawa Barat'
    ].join('\n');
}
