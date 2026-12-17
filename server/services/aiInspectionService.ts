import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type { LeafInspectionResult, TeaGrade } from '../domain/types.ts';

const ALLOWED_SAMPLE_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

let sharedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return sharedClient;
}

function resolveImageInput(params: {
  imageBase64?: string;
  mimeType?: string;
  sampleAssetPath?: string;
}): { base64Data: string; mimeType: string } {
  if (params.sampleAssetPath) {
    const fileName = path.basename(params.sampleAssetPath);
    const resolved = path.resolve(ALLOWED_SAMPLE_DIR, fileName);
    if (!resolved.startsWith(ALLOWED_SAMPLE_DIR + path.sep) || !fs.existsSync(resolved)) {
      throw new Error('INVALID_SAMPLE_PATH');
    }
    const buffer = fs.readFileSync(resolved);
    return {
      base64Data: buffer.toString('base64'),
      mimeType: fileName.endsWith('.png') ? 'image/png' : 'image/jpeg',
    };
  }

  if (!params.imageBase64) {
    throw new Error('MISSING_IMAGE');
  }

  const cleaned = params.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const mimeType =
    params.mimeType && /^image\/(jpeg|jpg|png|webp)$/i.test(params.mimeType)
      ? params.mimeType
      : 'image/jpeg';

  return { base64Data: cleaned, mimeType };
}

const VALID_GRADES: TeaGrade[] = ['grade_a_peko', 'grade_b_young', 'grade_c_mature'];

export async function inspectTeaLeafPhoto(params: {
  imageBase64?: string;
  mimeType?: string;
  sampleAssetPath?: string;
  blockCode?: string;
}): Promise<LeafInspectionResult> {
  let base64Data: string;
  let mimeType: string;

  try {
    const resolved = resolveImageInput(params);
    base64Data = resolved.base64Data;
    mimeType = resolved.mimeType;
  } catch {
    return {
      is_tea_related: false,
      status: 'service_fallback',
      suggested_grade: null,
      estimated_moisture_pct: null,
      confidence_score: 0,
      visual_indicators: ['Gambar tidak terbaca dengan baik.'],
      assistant_summary: 'Foto tidak dapat diproses. Silakan pilih grade daun secara manual di bawah.',
      next_action: 'manual_input',
      disclaimer: 'Analisis visual bersifat bantuan awal. Keputusan akhir di tangan mandor.',
    };
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch {
    return {
      is_tea_related: true,
      status: 'service_fallback',
      suggested_grade: null,
      estimated_moisture_pct: null,
      confidence_score: 0,
      visual_indicators: ['Layanan asisten AI sedang offline.'],
      assistant_summary: 'Foto disimpan sebagai bukti. Silakan tentukan grade daun secara manual.',
      next_action: 'manual_input',
      disclaimer: 'Analisis visual bersifat bantuan awal. Keputusan akhir mutlak di tangan mandor.',
    };
  }

  const prompt = [
    'Anda adalah AI Vision Quality Evaluator objektif khusus domain perkebunan dan rantai pasok teh (TeaStock AI).',
    'Tugas Anda menganalisa foto lapangan dengan aturan ketat berikut:',
    '1. Validasi objek teh (WAJIB):',
    '   - Periksa apakah foto menampilkan tanaman teh, daun teh segar/pucuk, hasil petikan di keranjang/karung, atau teh kering.',
    '   - JIKA gambar menampilkan objek lain (lantai, dinding, ruangan, wajah, tangan kosong, jalan, benda acak non-teh), tetapkan is_tea_related = false, status = "not_tea", suggested_grade = null, next_action = "retake_photo". DILARANG MENEBAK GRADE jika bukan teh.',
    '2. Validasi kejelasan foto:',
    '   - JIKA foto terlalu gelap/redup, sangat buram, atau objek tidak terlihat, tetapkan status = "unclear_image", is_tea_related = false, suggested_grade = null, next_action = "retake_photo".',
    '3. Jika teh terdeteksi jelas (status = "tea_detected"):',
    '   - is_tea_related = true, next_action = "confirm_grade_or_continue".',
    '   - Klasifikasikan suggested_grade ke salah satu: grade_a_peko (pucuk kuncup + 1-2 daun muda segar), grade_b_young (daun muda sedang 2-3 daun), grade_c_mature (daun tua lebih lebar/kasar).',
    '   - Berikan estimasi kadar air (60-85%) dan keyakinan visual (0.5-0.98).',
    '   - Berikan 2-3 indikator visual singkat dalam bahasa Indonesia sederhana.',
    '   - Berikan ringkasan ramah 1-2 kalimat untuk mandor kebun.',
    params.blockCode ? `Konteks blok kebun: ${params.blockCode}.` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64Data,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            is_tea_related: {
              type: 'boolean',
              description: 'True jika gambar menampilkan tanaman atau daun teh.',
            },
            status: {
              type: 'string',
              enum: ['tea_detected', 'not_tea', 'unclear_image'],
              description: 'Status deteksi objek teh atau kejelasan gambar.',
            },
            suggested_grade: {
              type: ['string', 'null'],
              enum: ['grade_a_peko', 'grade_b_young', 'grade_c_mature', null],
              description: 'Saran grade teh jika status tea_detected, atau null jika bukan teh/buram.',
            },
            estimated_moisture_pct: {
              type: ['number', 'null'],
              description: 'Estimasi kadar air pucuk segar 60-85, atau null jika bukan teh.',
            },
            confidence_score: {
              type: 'number',
              description: 'Skor keyakinan analisis antara 0.0 dan 1.0.',
            },
            visual_indicators: {
              type: 'array',
              items: { type: 'string' },
              description: 'Poin ciri visual yang terlihat di foto dalam bahasa Indonesia sederhana.',
            },
            assistant_summary: {
              type: 'string',
              description: 'Pesan ringkas dan ramah bagi pengguna.',
            },
            next_action: {
              type: 'string',
              enum: ['retake_photo', 'confirm_grade_or_continue', 'manual_input'],
              description: 'Tindakan yang disarankan untuk pengguna.',
            },
          },
          required: [
            'is_tea_related',
            'status',
            'confidence_score',
            'visual_indicators',
            'assistant_summary',
            'next_action',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new Error('EMPTY_AI_RESPONSE');
    }

    const parsed = JSON.parse(rawText) as Partial<LeafInspectionResult>;
    const status = parsed.status ?? (parsed.is_tea_related ? 'tea_detected' : 'not_tea');
    const isTea = Boolean(parsed.is_tea_related && status === 'tea_detected');

    const suggestedGrade: TeaGrade | null =
      isTea && VALID_GRADES.includes(parsed.suggested_grade as TeaGrade)
        ? (parsed.suggested_grade as TeaGrade)
        : isTea
          ? 'grade_b_young'
          : null;

    const moisture = isTea && Number.isFinite(Number(parsed.estimated_moisture_pct))
      ? Math.min(92, Math.max(50, Math.round(Number(parsed.estimated_moisture_pct))))
      : null;

    const confidence = Number(parsed.confidence_score);

    return {
      is_tea_related: isTea,
      status,
      suggested_grade: suggestedGrade,
      estimated_moisture_pct: moisture,
      confidence_score: Number.isFinite(confidence)
        ? Math.min(0.99, Math.max(0.3, Number(confidence.toFixed(2))))
        : 0.75,
      visual_indicators: Array.isArray(parsed.visual_indicators) && parsed.visual_indicators.length > 0
        ? parsed.visual_indicators.slice(0, 3).map(String)
        : isTea
          ? ['Daun teh terdeteksi. Silakan periksa langsung kondisi di keranjang.']
          : ['Arahkan kamera langsung ke daun teh di keranjang.'],
      assistant_summary:
        typeof parsed.assistant_summary === 'string' && parsed.assistant_summary.trim()
          ? parsed.assistant_summary.trim()
          : isTea
            ? 'Saran mutu awal tersedia. Anda tetap memegang keputusan akhir.'
            : 'Objek pada foto tidak dikenali sebagai daun teh. Silakan foto ulang atau pilih grade manual.',
      next_action: parsed.next_action ?? (isTea ? 'confirm_grade_or_continue' : 'retake_photo'),
      disclaimer:
        'Hasil analisa foto bersifat bantuan observasi awal, bukan keputusan mutlak. Keputusan akhir di tangan mandor/petugas.',
    };
  } catch {
    return {
      is_tea_related: true,
      status: 'service_fallback',
      suggested_grade: null,
      estimated_moisture_pct: null,
      confidence_score: 0,
      visual_indicators: ['Koneksi analisis sedang lambat.'],
      assistant_summary:
        'Analisis foto belum tersedia. Tidak masalah — Anda dapat langsung memilih grade secara manual di bawah.',
      next_action: 'manual_input',
      disclaimer: 'Analisis foto bersifat bantuan awal. Keputusan akhir di tangan mandor.',
    };
  }
}
