'use client';

import { CircleCheck, ImagePlus, Info, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react';

import { FormAlert } from '@/components/auth/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { CHANNEL_LABELS, GRADE_LABELS, REPORT_TYPE_LABELS } from '@/lib/builder/used-types';
import { clipboardImage, isTypingTarget } from '@/lib/clipboard-image';
import { USED_GRADES, type UsedGrade } from '@/lib/compat';
import { prepareImage } from '@/lib/image-upload';
import { formatBaht } from '@/lib/parts/catalog';
import { cn } from '@/lib/utils';
import { usedReportSchema } from '@/lib/validators/used';
import { submitUsedReport } from '@/server/actions/used';

import { type PickedPart, PartSearchField } from './part-search-field';

// ฟอร์มรายงานราคามือสอง /used/report (หัวข้อ 3.11, 5.4)
// ตรวจด้วย Zod schema เดียวกับฝั่งเซิร์ฟเวอร์ก่อนส่ง แล้วเซิร์ฟเวอร์ตรวจซ้ำอีกรอบ

type ReportType = keyof typeof REPORT_TYPE_LABELS;

const WARRANTY_PRESETS = [
  { label: 'ไม่มี', months: '0' },
  { label: '6 เดือน', months: '6' },
  { label: '1 ปี', months: '12' },
  { label: '2 ปี', months: '24' },
  { label: '3 ปี', months: '36' },
] as const;

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UsedReportForm({
  initialPart,
  today,
  initialPrice = null,
  initialGrade = 'B',
}: {
  initialPart: PickedPart | null;
  today: string;
  /** มาจากปุ่ม "รายงานราคานี้" ในหน้าจัดสเปก: ใส่ราคาที่เจอจริงและเกรดไว้ให้ */
  initialPrice?: number | null;
  initialGrade?: UsedGrade;
}) {
  const [part, setPart] = useState<PickedPart | null>(initialPart);
  const [priceText, setPriceText] = useState(initialPrice ? String(initialPrice) : '');
  const [grade, setGrade] = useState<UsedGrade>(initialGrade);
  const [reportType, setReportType] = useState<ReportType>('bought');
  const [warranty, setWarranty] = useState('0');
  const [proof, setProof] = useState<{ file: File; previewUrl: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  const selectProofFile = (file: File | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (!file) {
      setProof(null);
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    previewUrlRef.current = previewUrl;
    setProof({ file, previewUrl });
  };

  // ล้าง Object URL ของรูปพรีวิวเมื่อออกจากหน้า
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  // วางรูปหลักฐานจากคลิปบอร์ด (Ctrl+V) เช่นแคปหน้าจอประกาศขายแล้ววางได้เลย
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (done || pending || isTypingTarget(event.target)) return;
    const file = clipboardImage(event.clipboardData);
    if (!file) return;
    event.preventDefault();
    selectProofFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  });

  useEffect(() => {
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  const clearProof = () => {
    selectProofFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const resetForNext = (keepPart: boolean) => {
    setDone(false);
    setError(null);
    setPriceText('');
    setWarranty('0');
    clearProof();
    if (!keepPart) setPart(null);
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    if (part) form.set('partId', String(part.id));
    form.set('grade', grade);
    form.set('reportType', reportType);
    const check = usedReportSchema.safeParse(
      Object.fromEntries([...form.entries()].filter(([key]) => key !== 'proof')),
    );
    if (!part) return setError('กรุณาเลือกรุ่นอะไหล่');
    if (!check.success) return setError(check.error.issues[0]?.message ?? 'ข้อมูลไม่ถูกต้อง');

    const inputProof = form.get('proof');
    const selectedProof =
      proof?.file ?? (inputProof instanceof File && inputProof.size > 0 ? inputProof : null);

    startTransition(async () => {
      // รูปหลักฐานใหญ่เกิน 2 MB หรือชนิดอื่น ย่อและแปลงในเบราว์เซอร์ก่อนส่ง (ไม่แนบรูปก็ส่งได้)
      if (selectedProof && selectedProof.size > 0) {
        const prepared = await prepareImage(selectedProof);
        if (!prepared.ok) return setError(prepared.error);
        form.set('proof', prepared.file);
      } else {
        form.delete('proof');
      }
      try {
        const result = await submitUsedReport(form);
        if (!result.ok) return setError(result.error);
        setDone(true);
        formRef.current?.reset();
        selectProofFile(null);
      } catch {
        // เน็ตหลุดระหว่างส่ง (รูปหลักฐานทำให้คำขอใหญ่และนานขึ้น): บอกในฟอร์ม ไม่ให้ทั้งหน้าพัง
        setError('ส่งรายงานไม่สำเร็จ ลองใหม่อีกครั้ง');
      }
    });
  };

  // ข้อความช่วยเทียบราคาที่กรอกกับราคาอ้างอิงของรุ่นที่เลือก กันพิมพ์เลขผิดหลัก
  const parsedPrice = Number(priceText);
  const priceHint = (() => {
    if (!part || !Number.isFinite(parsedPrice) || parsedPrice <= 0) return null;
    if (part.availability === 'used_only') {
      if (part.usedPrice && part.usedPrice.median > 0) {
        const pct = Math.round((parsedPrice / part.usedPrice.median) * 100);
        return {
          warn: pct < 50 || pct > 150,
          text: `คิดเป็น ${pct}% ของราคากลางเกรด B (${formatBaht(part.usedPrice.median)})`,
        };
      }
      return null;
    }
    if (part.price > 0) {
      const pct = Math.round((parsedPrice / part.price) * 100);
      if (pct > 100) {
        return {
          warn: true,
          text: `สูงกว่าราคามือหนึ่ง (${formatBaht(part.price)}) · ลองตรวจตัวเลขอีกครั้ง`,
        };
      }
      if (pct < 25) {
        return {
          warn: true,
          text: `คิดเป็น ${pct}% ของราคาใหม่ (${formatBaht(part.price)}) · ต่ำมาก ลองตรวจว่าพิมพ์หลักครบไหม`,
        };
      }
      return {
        warn: false,
        text: `คิดเป็น ${pct}% ของราคามือหนึ่ง (${formatBaht(part.price)})`,
      };
    }
    return null;
  })();

  if (done) {
    return (
      <div className="mt-5 flex max-w-2xl flex-col items-start gap-3 rounded-xl border border-ok-border bg-ok-soft p-5">
        <p className="flex items-center gap-2 font-semibold text-ok-fg">
          <CircleCheck aria-hidden className="size-5" />
          ส่งรายงานแล้ว ขอบคุณที่ช่วยกัน
        </p>
        <p className="text-sm">
          แอดมินจะตรวจก่อนนำไปคำนวณราคากลาง ผลการตรวจจะแจ้งในการแจ้งเตือนของคุณ
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => resetForNext(false)}>
            รายงานรุ่นอื่น
          </Button>
          {part && (
            <Button type="button" variant="secondary" onClick={() => resetForNext(true)}>
              รายงานรุ่นเดิมอีกครั้ง
            </Button>
          )}
          <Button asChild variant="ghost">
            <Link href="/used">กลับไปตลาดมือสอง</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      noValidate
      className="mt-5 flex max-w-4xl flex-col gap-6"
    >
      {/* ขั้นที่ 1: เลือกรุ่นอะไหล่ */}
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="mb-3 flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
              part ? 'bg-ok-soft text-ok-fg ring-1 ring-ok-border' : 'text-on-brand bg-brand',
            )}
          >
            {part ? <CircleCheck className="size-4" /> : '1'}
          </span>
          <div>
            <p className="text-sm font-semibold">
              {part ? 'เลือกรุ่นอะไหล่แล้ว' : 'ขั้นที่ 1 · ค้นหาและเลือกรุ่นอะไหล่'}
            </p>
            {!part && (
              <p className="text-xs text-muted-foreground">
                พิมพ์ชื่อรุ่นได้เลย หรือกดเลือกหมวดหมู่เพื่อดูรายการพร้อมรูป
              </p>
            )}
          </div>
        </div>
        <PartSearchField value={part} onChange={setPart} layout="wide" />
      </section>

      {/* ขั้นที่ 2: กรอกราคา สภาพ และรายละเอียด */}
      <section className="flex flex-col gap-5 rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn(
              'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
              part ? 'text-on-brand bg-brand' : 'bg-surface-2 text-muted-foreground',
            )}
          >
            2
          </span>
          <div>
            <h2 className="text-sm font-semibold">ขั้นที่ 2 · รายละเอียดราคาและสภาพ</h2>
            <p className="text-xs text-muted-foreground">
              ระบุราคาและสภาพที่พบจริง ยิ่งข้อมูลครบ ราคากลางยิ่งแม่นยำ
            </p>
          </div>
        </div>

        {/* ราคา + ประเภทรายงาน */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="price">ราคา (บาท)</Label>
            <Input
              id="price"
              name="price"
              inputMode="numeric"
              placeholder="เช่น 4500"
              className="font-mono text-base"
              value={priceText}
              onChange={(event) => setPriceText(event.target.value.replace(/[^\d]/g, ''))}
              required
            />
            {priceHint && (
              <p
                className={cn(
                  'flex items-start gap-1 text-xs',
                  priceHint.warn ? 'text-warn-fg' : 'text-info-fg',
                )}
              >
                {priceHint.warn ? (
                  <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                ) : (
                  <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                )}
                <span>{priceHint.text}</span>
              </p>
            )}
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm font-medium">ประเภทรายงาน</legend>
            <div className="grid grid-cols-3 gap-2">
              {(Object.entries(REPORT_TYPE_LABELS) as [ReportType, string][]).map(
                ([value, label]) => {
                  const selected = reportType === value;
                  return (
                    <label
                      key={value}
                      className={cn(
                        'flex h-10 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-xs font-medium transition-colors sm:text-sm',
                        selected
                          ? 'border-brand bg-brand-soft text-brand-soft-fg'
                          : 'border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground',
                      )}
                    >
                      <input
                        type="radio"
                        name="reportType"
                        value={value}
                        checked={selected}
                        onChange={() => setReportType(value)}
                        className="sr-only"
                      />
                      {label}
                    </label>
                  );
                },
              )}
            </div>
          </fieldset>
        </div>

        {/* เกรดสภาพ: เลือกด้วยการ์ด 3 ใบเห็นคำอธิบายครบในทีเดียว (ใช้สีม่วงของหมวดมือสอง) */}
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-sm font-medium">เกรดสภาพ</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {USED_GRADES.map((g) => {
              const selected = grade === g;
              return (
                <label
                  key={g}
                  className={cn(
                    'flex cursor-pointer flex-col gap-0.5 rounded-lg border p-3 transition-colors',
                    selected
                      ? 'border-used bg-used-soft text-used-fg'
                      : 'border-border bg-surface hover:border-border-strong',
                  )}
                >
                  <input
                    type="radio"
                    name="grade"
                    value={g}
                    checked={selected}
                    onChange={() => setGrade(g)}
                    className="sr-only"
                  />
                  <span className="text-sm font-semibold">เกรด {g}</span>
                  <span
                    className={cn(
                      'text-xs',
                      selected ? 'text-used-fg/90' : 'text-muted-foreground',
                    )}
                  >
                    {GRADE_LABELS[g].detail}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* ช่องทาง, วันที่, จังหวัด, ประกัน */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="channel">ช่องทาง</Label>
            <NativeSelect id="channel" name="channel" defaultValue="facebook">
              {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="seenAt">วันที่เห็นหรือซื้อขาย</Label>
            <Input id="seenAt" name="seenAt" type="date" defaultValue={today} max={today} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="warrantyMonthsLeft">ประกันเหลือ (เดือน)</Label>
            <Input
              id="warrantyMonthsLeft"
              name="warrantyMonthsLeft"
              inputMode="numeric"
              value={warranty}
              onChange={(event) => setWarranty(event.target.value.replace(/[^\d]/g, ''))}
              className="font-mono"
            />
            <div className="flex flex-wrap gap-1.5">
              {WARRANTY_PRESETS.map((preset) => (
                <button
                  key={preset.months}
                  type="button"
                  onClick={() => setWarranty(preset.months)}
                  className={cn(
                    'rounded-sm border px-2 py-0.5 text-2xs font-medium transition-colors',
                    warranty === preset.months
                      ? 'border-brand bg-brand-soft text-brand-soft-fg'
                      : 'border-border bg-surface-2 text-muted-foreground hover:text-foreground',
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="province">จังหวัด (ไม่บังคับ)</Label>
            <Input id="province" name="province" maxLength={40} placeholder="เช่น กรุงเทพมหานคร" />
          </div>
        </div>

        {/* รูปหลักฐาน พร้อมพรีวิวและรองรับ Ctrl+V */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="proof">รูปหลักฐาน (ไม่บังคับ)</Label>
          <div className="flex flex-col gap-3 rounded-lg border border-dashed border-border bg-surface-2/40 p-3 sm:flex-row sm:items-center">
            {proof ? (
              <div className="relative flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- พรีวิวไฟล์ที่เพิ่งเลือกในเบราว์เซอร์ (blob URL) */}
                <img
                  src={proof.previewUrl}
                  alt="ตัวอย่างรูปหลักฐาน"
                  className="size-20 shrink-0 rounded-md bg-white object-contain p-0.5 ring-1 ring-border"
                />
                <div className="min-w-0 text-xs">
                  <p className="truncate font-medium">{proof.file.name || 'รูปจากคลิปบอร์ด'}</p>
                  <p className="text-muted-foreground">{formatFileSize(proof.file.size)}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearProof}
                    className="mt-1 h-7 px-2 text-xs text-err-fg hover:text-err-fg"
                  >
                    <Trash2 aria-hidden className="size-3.5" />
                    ลบรูป
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ImagePlus aria-hidden className="size-5 shrink-0 text-subtle" />
                <span>เลือกไฟล์รูป หรือกด Ctrl+V วางภาพหน้าจอที่แคปไว้ได้เลย</span>
              </div>
            )}
            <div className="sm:ml-auto">
              <Input
                ref={fileInputRef}
                id="proof"
                name="proof"
                type="file"
                accept="image/*"
                className="h-auto max-w-xs py-1.5 text-xs"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  selectProofFile(file);
                }}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            รูปใหญ่ระบบย่อให้เองก่อนส่ง · ปิดชื่อและเบอร์โทรในรูปก่อนแนบ
          </p>
        </div>

        {error && (
          <FormAlert variant="err" icon={<TriangleAlert aria-hidden />}>
            {error}
          </FormAlert>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <Button type="submit" disabled={pending}>
            {pending ? 'กำลังส่ง…' : 'ส่งรายงาน'}
          </Button>
          {!part && (
            <span className="text-xs text-muted-foreground">กรุณาเลือกรุ่นอะไหล่ด้านบนก่อนส่ง</span>
          )}
        </div>
      </section>
    </form>
  );
}
