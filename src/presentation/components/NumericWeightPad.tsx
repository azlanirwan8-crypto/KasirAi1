import { Delete, AlertTriangle } from 'lucide-react';

interface NumericWeightPadProps {
  value: string;
  onChange: (next: string) => void;
  maxKg?: number;
  minKg?: number;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;

export function NumericWeightPad({
  value,
  onChange,
  maxKg = 500,
  minKg = 0.5,
}: NumericWeightPadProps) {
  const numeric = Number(value);
  const isOverLimit = Number.isFinite(numeric) && numeric > maxKg;
  const isUnderLimit = value !== '' && Number.isFinite(numeric) && numeric < minKg;
  const isHighWarning = Number.isFinite(numeric) && numeric > 150 && numeric <= maxKg;

  const handleKeyPress = (key: (typeof KEYS)[number]) => {
    if (key === 'del') {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === '.') {
      if (value.includes('.')) return;
      onChange(value === '' ? '0.' : `${value}.`);
      return;
    }
    // Restrict to 1 decimal place and max 5 chars
    const dotIndex = value.indexOf('.');
    if (dotIndex !== -1 && value.length - dotIndex > 1) return;
    if (value.length >= 5) return;

    const next = value === '0' ? key : `${value}${key}`;
    onChange(next);
  };

  const handleQuickAdd = (amount: number) => {
    const current = Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
    const next = Math.min(maxKg, Number((current + amount).toFixed(1)));
    onChange(String(next));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3.5 py-2.5">
        <div className="min-w-0">
          <span className="block text-xs font-medium text-[#526056]">Berat Timbangan</span>
          <span className="text-[11px] text-[#6B796E]">0.5 – 500 kg</span>
        </div>
        <div className="flex items-baseline justify-end gap-1 shrink-0">
          <input
            type="text"
            inputMode="decimal"
            aria-label="Berat panen dalam kilogram"
            value={value}
            onChange={(e) => {
              const sanitized = e.target.value.replace(/[^0-9.]/g, '');
              if ((sanitized.match(/\./g) || []).length <= 1) {
                onChange(sanitized.slice(0, 5));
              }
            }}
            placeholder="0.0"
            className="w-24 bg-transparent text-right font-mono-num text-2xl font-semibold tracking-tight text-[#17211B] focus:outline-none"
          />
          <span className="font-mono-num text-sm font-medium text-[#526056]">kg</span>
        </div>
      </div>

      {isOverLimit && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Berat melebihi batas wajar 500 kg per batch. Mohon cek angka atau bagi menjadi 2 catatan.</span>
        </div>
      )}

      {isUnderLimit && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Berat minimal pencatatan adalah 0.5 kg.</span>
        </div>
      )}

      {isHighWarning && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Timbangan di atas 150 kg — pastikan angka sudah sesuai sebelum disimpan.</span>
        </div>
      )}

      <div className="grid grid-cols-4 gap-1.5">
        {[10, 25, 50].map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => handleQuickAdd(preset)}
            className="min-h-[44px] rounded-xl border border-[#DCE2D7] bg-white px-2 text-xs font-semibold text-[#1B4D3E] transition-colors hover:bg-[#EDF2EE] active:scale-[0.98] whitespace-nowrap"
          >
            +{preset} kg
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange('')}
          className="min-h-[44px] rounded-xl border border-[#DCE2D7] bg-white px-2 text-xs font-medium text-[#526056] transition-colors hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap"
        >
          Reset
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => handleKeyPress(key)}
            aria-label={key === 'del' ? 'Hapus angka' : `Angka ${key}`}
            className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#E2E6DC] bg-white font-mono-num text-base font-semibold text-[#17211B] transition-colors hover:bg-[#F3F5F0] active:scale-[0.97]"
          >
            {key === 'del' ? <Delete className="h-4 w-4 text-[#526056]" /> : key}
          </button>
        ))}
      </div>
    </div>
  );
}
