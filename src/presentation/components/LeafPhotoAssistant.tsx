import { useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Info, Loader2, RefreshCw, Trash2, Upload } from 'lucide-react';
import { apiClient } from '../../data/apiClient.ts';
import { GRADE_LABELS, type LeafInspectionResult, type TeaGrade } from '../../domain/models.ts';

const SAMPLE_PHOTOS = [
  {
    id: 'sample-a',
    label: 'Contoh Pucuk Muda',
    path: '/src/assets/images/tea_sample_grade_a_1797474013912.jpg',
    caption: 'Pucuk kuncup & 2 daun muda',
  },
  {
    id: 'sample-b',
    label: 'Contoh Daun Campuran',
    path: '/src/assets/images/tea_sample_grade_b_1797474014320.jpg',
    caption: 'Daun lebih lebar & tangkai',
  },
];

async function compressImageFile(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Gagal membaca berkas foto.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas foto.'));
    reader.readAsDataURL(file);
  });

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      el.src = rawDataUrl;
    });

    const maxDim = 960;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;

    ctx.drawImage(img, 0, 0, targetW, targetH);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return rawDataUrl;
  }
}

interface LeafPhotoAssistantProps {
  blockCode: string;
  isOfflineMode: boolean;
  selectedGrade: TeaGrade;
  onSelectGrade: (grade: TeaGrade) => void;
  overrideReason: string;
  onChangeOverrideReason: (reason: string) => void;
  analysis: LeafInspectionResult | null;
  onAnalysisChange: (result: LeafInspectionResult | null) => void;
  photoPreview: string | null;
  onPhotoPreviewChange: (preview: string | null) => void;
}

export function LeafPhotoAssistant({
  blockCode,
  isOfflineMode,
  selectedGrade,
  onSelectGrade,
  overrideReason,
  onChangeOverrideReason,
  analysis,
  onAnalysisChange,
  photoPreview,
  onPhotoPreviewChange,
}: LeafPhotoAssistantProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const requestSeqRef = useRef(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);

  const runSampleAnalysis = async (samplePath: string) => {
    const seq = ++requestSeqRef.current;
    onPhotoPreviewChange(samplePath);
    onAnalysisChange(null);
    setAiNotice(null);

    if (isOfflineMode) {
      setAiNotice('Mode offline kebun aktif. Foto tersimpan di HP, silakan pilih mutu daun di bawah.');
      return;
    }

    setAnalyzing(true);
    try {
      const res = await apiClient.inspectLeafPhoto({
        sample_asset_path: samplePath,
        block_code: blockCode,
      });
      if (seq !== requestSeqRef.current) return;
      onAnalysisChange(res.analysis);
      if (res.analysis.status === 'tea_detected' && res.analysis.suggested_grade) {
        onSelectGrade(res.analysis.suggested_grade);
      }
    } catch {
      if (seq !== requestSeqRef.current) return;
      setAiNotice('Analisis foto sedang lambat. Anda dapat langsung memilih mutu daun di bawah.');
    } finally {
      if (seq === requestSeqRef.current) setAnalyzing(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const seq = ++requestSeqRef.current;
    setAiNotice(null);
    onAnalysisChange(null);

    let compressedDataUrl = '';
    try {
      compressedDataUrl = await compressImageFile(file);
    } catch {
      if (seq === requestSeqRef.current) {
        setAiNotice('Foto tidak terbaca oleh HP. Silakan ambil ulang atau pilih mutu daun secara manual.');
      }
      return;
    }

    if (seq !== requestSeqRef.current) return;
    onPhotoPreviewChange(compressedDataUrl);

    if (isOfflineMode) {
      setAiNotice('Mode offline aktif. Foto dikompresi & disimpan di HP, silakan pilih mutu daun di bawah.');
      return;
    }

    setAnalyzing(true);
    try {
      const res = await apiClient.inspectLeafPhoto({
        image_base64: compressedDataUrl,
        mime_type: 'image/jpeg',
        block_code: blockCode,
      });
      if (seq !== requestSeqRef.current) return;
      onAnalysisChange(res.analysis);
      if (res.analysis.status === 'tea_detected' && res.analysis.suggested_grade) {
        onSelectGrade(res.analysis.suggested_grade);
      }
    } catch {
      if (seq !== requestSeqRef.current) return;
      setAiNotice('Analisis foto belum berhasil terhubung. Anda tetap dapat memilih mutu daun di bawah.');
    } finally {
      if (seq === requestSeqRef.current) setAnalyzing(false);
    }
  };

  const clearPhoto = () => {
    requestSeqRef.current += 1;
    setAnalyzing(false);
    onPhotoPreviewChange(null);
    onAnalysisChange(null);
    setAiNotice(null);
  };

  const isManualOverride =
    analysis !== null &&
    analysis.status === 'tea_detected' &&
    analysis.suggested_grade !== null &&
    analysis.suggested_grade !== selectedGrade;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-[#17211B] sm:text-sm">Foto Keranjang Daun (Opsional)</h3>
          <p className="text-[11px] text-[#526056]">
            Foto membantu saran mutu awal. Keputusan akhir di tangan Anda.
          </p>
        </div>
        {photoPreview && (
          <button
            type="button"
            onClick={clearPhoto}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-3 text-xs font-semibold text-[#526056] hover:bg-[#EDF2EE] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Ganti Foto</span>
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
      />

      {!photoPreview ? (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#8EA194] bg-[#F8FAF7] px-3.5 py-2.5 text-sm font-semibold text-[#1B4D3E] transition-colors hover:bg-[#EDF2EE] active:scale-[0.99]"
          >
            <Camera className="h-4 w-4 shrink-0" />
            <span>Ambil / Pilih Foto Daun</span>
            <Upload className="h-4 w-4 shrink-0 opacity-70" />
          </button>

          <div>
            <p className="mb-1.5 text-[11px] font-medium text-[#526056]">Atau coba contoh foto kebun:</p>
            <div className="grid grid-cols-2 gap-2">
              {SAMPLE_PHOTOS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => void runSampleAnalysis(sample.path)}
                  className="group flex items-center gap-2.5 overflow-hidden rounded-xl border border-[#DCE2D7] bg-white p-1.5 text-left transition-colors hover:border-[#1B4D3E]"
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#E9EFEA]">
                    <img
                      src={sample.path}
                      alt={sample.label}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="text-xs font-semibold text-[#17211B] truncate">{sample.label}</div>
                    <div className="text-[10px] text-[#526056] truncate">{sample.caption}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] p-3">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <div className="aspect-[16/10] w-full overflow-hidden rounded-lg bg-[#E9EFEA] sm:h-28 sm:w-36 shrink-0">
              <img
                src={photoPreview}
                alt="Pratinjau foto daun teh"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="flex-1 space-y-1.5">
              {analyzing && (
                <div className="flex items-center gap-2 py-1.5 text-xs font-medium text-[#1B4D3E]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Memeriksa tampilan pucuk & kesegaran daun...</span>
                </div>
              )}

              {aiNotice && !analyzing && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                  {aiNotice}
                </div>
              )}

              {analysis && !analyzing && (
                <div className="space-y-1.5">
                  {analysis.status === 'not_tea' || analysis.status === 'unclear_image' ? (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 space-y-2 text-xs text-amber-950">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
                        <span>
                          {analysis.status === 'not_tea'
                            ? 'Foto Tidak Terlihat Seperti Daun Teh'
                            : 'Foto Terlalu Gelap / Buram'}
                        </span>
                      </div>
                      <p className="leading-relaxed">{analysis.assistant_summary}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-bold text-amber-900 hover:bg-amber-100"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>Foto Ulang</span>
                        </button>
                        <button
                          type="button"
                          onClick={clearPhoto}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DCE2D7] bg-white px-3 text-xs font-semibold text-[#526056] hover:bg-slate-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus Foto</span>
                        </button>
                      </div>
                    </div>
                  ) : analysis.status === 'service_fallback' ? (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      {analysis.assistant_summary}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#526056]">
                        <span className="font-semibold text-[#1B4D3E]">Saran AI</span>
                        {analysis.suggested_grade && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{GRADE_LABELS[analysis.suggested_grade].short}</span>
                          </>
                        )}
                        {analysis.estimated_moisture_pct && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">Air ~{analysis.estimated_moisture_pct}%</span>
                          </>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-[#17211B]">{analysis.assistant_summary}</p>
                      <ul className="space-y-0.5 text-[11px] text-[#526056]">
                        {analysis.visual_indicators.slice(0, 2).map((point, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#1B4D3E]" />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="flex items-start gap-1 text-[10px] text-[#6B796E]">
                        <Info className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>{analysis.disclaimer}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="space-y-1.5 pt-0.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-[#17211B]">
            Pilih Mutu Daun Akhir {isManualOverride ? '(Diubah Manual)' : ''}
          </label>
          {analysis && analysis.suggested_grade && (
            <span className="text-[11px] text-[#526056]">
              Saran AI: {GRADE_LABELS[analysis.suggested_grade].short}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:gap-2">
          {(['grade_a_peko', 'grade_b_young', 'grade_c_mature'] as TeaGrade[]).map((grade) => {
            const active = selectedGrade === grade;
            const isSuggested = analysis?.suggested_grade === grade;
            return (
              <button
                key={grade}
                type="button"
                onClick={() => onSelectGrade(grade)}
                className={`min-h-[46px] rounded-xl border px-3 py-2 text-left transition-colors ${
                  active
                    ? 'border-[#1B4D3E] bg-[#1B4D3E] text-white'
                    : 'border-[#DCE2D7] bg-white text-[#17211B] hover:bg-[#F3F5F0]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{GRADE_LABELS[grade].short}</span>
                  {isSuggested && (
                    <span
                      className={`text-[10px] font-semibold ${active ? 'text-[#CBE5D6]' : 'text-[#1B4D3E]'}`}
                    >
                      Saran AI
                    </span>
                  )}
                </div>
                <div className={`mt-0.5 text-[11px] ${active ? 'text-white/85' : 'text-[#526056]'}`}>
                  {GRADE_LABELS[grade].hint}
                </div>
              </button>
            );
          })}
        </div>

        {isManualOverride && (
          <div className="pt-1">
            <label className="mb-1 block text-xs font-medium text-[#526056]">
              Catatan Penyesuaian Mandor (Opsional)
            </label>
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => onChangeOverrideReason(e.target.value)}
              placeholder="Contoh: daun bagian bawah keranjang lebih tua dari foto permukaan"
              className="min-h-[44px] w-full rounded-xl border border-[#DCE2D7] bg-white px-3 text-xs text-[#17211B] focus:border-[#1B4D3E] focus:outline-none"
            />
          </div>
        )}
      </div>
    </div>
  );
}
