'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { CATEGORY_ICONS, PartImage } from '@/components/parts/part-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatBaht,
  type PartFacets,
  type PartListItem,
  type PartSort,
  type PartsResponse,
  SORT_OPTIONS,
} from '@/lib/parts/catalog';
import { CATEGORY_LABELS, CATEGORY_SLUGS, type CategorySlug } from '@/lib/parts/spec-fields';
import { cn } from '@/lib/utils';

// ช่องเลือกรุ่นอะไหล่: ค้นหาข้ามทุกหมวดได้ทันที กดสลับหมวด กรองยี่ห้อ/มือสอง เรียงลำดับ แสดงรูปและสเปกย่อ
// ใช้ร่วมกันทั้งฟอร์มรายงานราคามือสอง (/used/report) และฟอร์มบันทึกราคาสำรวจของแอดมิน (/admin/used-prices)

export type PickedPart = Pick<
  PartListItem,
  'id' | 'model' | 'brandName' | 'categorySlug' | 'price'
> & {
  slug?: string;
  imageUrl?: string | null;
  availability?: PartListItem['availability'];
  chips?: string[];
  usedPrice?: PartListItem['usedPrice'];
};

type CategoryFilter = 'all' | CategorySlug;
type AvailabilityFilter = '' | 'used_only';

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('โหลดข้อมูลไม่สำเร็จ');
  return response.json() as Promise<T>;
}

function PartPriceText({ part, align = 'right' }: { part: PickedPart; align?: 'left' | 'right' }) {
  if (part.availability === 'used_only') {
    if (part.usedPrice) {
      return (
        <span
          className={cn(
            'flex flex-col leading-tight',
            align === 'right' ? 'items-end text-right' : 'items-start text-left',
          )}
        >
          <span className="font-mono text-xs font-semibold text-used-fg tabular-nums">
            {part.usedPrice.source === 'estimate' ? '~' : ''}
            {formatBaht(part.usedPrice.median)}
          </span>
          <span className="text-[11px] text-muted-foreground">มือสองเกรด B</span>
        </span>
      );
    }
    return (
      <span
        className={cn(
          'flex flex-col leading-tight',
          align === 'right' ? 'items-end text-right' : 'items-start text-left',
        )}
      >
        <span className="font-mono text-xs text-muted-foreground tabular-nums">
          {formatBaht(part.price)}
        </span>
        <span className="text-[11px] text-muted-foreground">ราคาเปิดตัว</span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        'flex flex-col leading-tight',
        align === 'right' ? 'items-end text-right' : 'items-start text-left',
      )}
    >
      <span className="font-mono text-xs font-semibold tabular-nums">{formatBaht(part.price)}</span>
      <span className="text-[11px] text-muted-foreground">ราคาใหม่</span>
    </span>
  );
}

export function PartSearchField({
  value,
  onChange,
  legend = 'รุ่นอะไหล่',
  layout = 'compact',
}: {
  value: PickedPart | null;
  onChange: (part: PickedPart | null) => void;
  legend?: string;
  /** 'wide' ใช้ 2 คอลัมน์บนหน้าจอใหญ่ (หน้ารายงานราคา) · 'compact' ใช้ 1 คอลัมน์ (กล่องแคบในหน้าแอดมิน) */
  layout?: 'compact' | 'wide';
}) {
  const [category, setCategory] = useState<CategoryFilter>(value?.categorySlug ?? 'all');
  const [query, setQuery] = useState('');
  const [brandId, setBrandId] = useState('');
  const [availability, setAvailability] = useState<AvailabilityFilter>('');
  const [sort, setSort] = useState<PartSort>('popular');
  const [page, setPage] = useState(1);

  const debouncedQuery = useDebounced(query.trim(), 250);

  const params = new URLSearchParams({ sort, page: String(page) });
  if (category !== 'all') params.set('category', category);
  if (debouncedQuery) params.set('q', debouncedQuery);
  if (brandId) params.append('brand', brandId);
  if (availability) params.set('availability', availability);
  const queryString = params.toString();

  const partsQuery = useQuery({
    queryKey: ['part-search', queryString],
    queryFn: ({ signal }) => fetchJson<PartsResponse>(`/api/parts?${queryString}`, signal),
    enabled: value === null,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const facetsQuery = useQuery({
    queryKey: ['facets', category],
    queryFn: ({ signal }) =>
      fetchJson<PartFacets>(`/api/parts/facets?category=${category}`, signal),
    enabled: value === null && category !== 'all',
    staleTime: 5 * 60_000,
  });

  const data = partsQuery.data;
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 24;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, page * pageSize);

  const hasActiveFilter =
    category !== 'all' || query.trim() !== '' || brandId !== '' || availability !== '';

  const selectCategory = (next: CategoryFilter) => {
    setCategory(next);
    setBrandId('');
    setPage(1);
  };

  const resetFilters = () => {
    setCategory('all');
    setQuery('');
    setBrandId('');
    setAvailability('');
    setSort('popular');
    setPage(1);
  };

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-sm font-semibold">{legend}</legend>

      {value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-brand-soft/40 p-3 sm:flex-nowrap sm:p-4">
          <PartImage
            src={value.imageUrl ?? null}
            alt={`${value.brandName} ${value.model}`}
            category={value.categorySlug}
            brand={value.brandName}
            size={72}
            className="size-16 shrink-0 sm:size-18"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="neutral" className="h-5 px-1.5 text-2xs">
                {CATEGORY_LABELS[value.categorySlug]}
              </Badge>
              {value.availability === 'used_only' && (
                <Badge variant="used" className="h-5 px-1.5 text-2xs">
                  มีแต่มือสอง
                </Badge>
              )}
            </div>
            <p className="mt-1 font-semibold break-words">
              {value.brandName} {value.model}
            </p>
            {value.chips && value.chips.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {value.chips.slice(0, 4).map((chip) => (
                  <span
                    key={chip}
                    className="inline-flex h-5 items-center rounded-xs bg-surface px-1.5 font-mono text-2xs text-muted-foreground ring-1 ring-border"
                  >
                    {chip}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {value.availability === 'used_only' ? (
                <>
                  {value.usedPrice && (
                    <span className="font-medium text-used-fg">
                      ราคากลางเกรด B{' '}
                      <span className="font-mono">
                        {value.usedPrice.source === 'estimate' ? '~' : ''}
                        {formatBaht(value.usedPrice.median)}
                      </span>
                    </span>
                  )}
                  <span>
                    ราคาเปิดตัว <span className="font-mono">{formatBaht(value.price)}</span>
                  </span>
                </>
              ) : (
                <span>
                  ราคามือหนึ่ง{' '}
                  <span className="font-mono font-medium text-foreground">
                    {formatBaht(value.price)}
                  </span>
                </span>
              )}
              {value.slug && (
                <Link
                  href={`/parts/${value.categorySlug}/${value.slug}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 text-link hover:underline"
                >
                  ดูสเปกรุ่นนี้
                  <ExternalLink aria-hidden className="size-3" />
                </Link>
              )}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange(null)}
            className="ml-auto shrink-0"
          >
            <X aria-hidden />
            เปลี่ยนรุ่น
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* ช่องค้นหาหลัก: พิมพ์ชื่อรุ่นหรือยี่ห้อได้ทันทีโดยไม่ต้องเลือกหมวดก่อน */}
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle"
            />
            <Input
              type="search"
              aria-label="ค้นหาชื่อรุ่น"
              placeholder="พิมพ์ชื่อรุ่นหรือยี่ห้อ เช่น RTX 4060, Ryzen 5 5500, B650..."
              className="pr-9 pl-9"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
            {query && (
              <button
                type="button"
                aria-label="ล้างคำค้น"
                onClick={() => {
                  setQuery('');
                  setPage(1);
                }}
                className="absolute top-1/2 right-2.5 grid size-6 -translate-y-1/2 place-items-center rounded-sm text-subtle hover:bg-surface-2 hover:text-foreground"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            )}
          </div>

          {/* แถบปุ่มหมวดหมู่พร้อมไอคอน กดสลับหมวดได้ในคลิกเดียว */}
          <div role="group" aria-label="เลือกหมวดอะไหล่" className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={category === 'all'}
              onClick={() => selectCategory('all')}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
                category === 'all'
                  ? 'text-on-brand border-brand bg-brand'
                  : 'border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground',
              )}
            >
              <LayoutGrid aria-hidden className="size-3.5 shrink-0" />
              ทุกหมวด
            </button>
            {CATEGORY_SLUGS.map((cat) => {
              const Icon = CATEGORY_ICONS[cat];
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectCategory(cat)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
                    active
                      ? 'text-on-brand border-brand bg-brand'
                      : 'border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground',
                  )}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  {CATEGORY_LABELS[cat]}
                </button>
              );
            })}
          </div>

          {/* ตัวกรองย่อย: ยี่ห้อ (เมื่อเลือกหมวด), เฉพาะรุ่นมีแต่มือสอง, เรียงลำดับ */}
          <div className="flex flex-wrap items-center gap-2">
            {category !== 'all' && facetsQuery.data && facetsQuery.data.brands.length > 1 && (
              <div className="w-36 sm:w-40">
                <NativeSelect
                  aria-label="กรองตามยี่ห้อ"
                  value={brandId}
                  onChange={(event) => {
                    setBrandId(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 text-xs"
                >
                  <option value="">ทุกยี่ห้อ</option>
                  {facetsQuery.data.brands.map((brand) => (
                    <option key={brand.id} value={String(brand.id)}>
                      {brand.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}
            <div className="w-38 sm:w-42">
              <NativeSelect
                aria-label="เรียงลำดับ"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as PartSort);
                  setPage(1);
                }}
                className="h-9 text-xs"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    เรียง: {option.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <button
              type="button"
              aria-pressed={availability === 'used_only'}
              onClick={() => {
                setAvailability((prev) => (prev === 'used_only' ? '' : 'used_only'));
                setPage(1);
              }}
              className={cn(
                'inline-flex h-9 items-center rounded-md border px-2.5 text-xs font-medium transition-colors',
                availability === 'used_only'
                  ? 'border-used bg-used-soft text-used-fg'
                  : 'border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground',
              )}
            >
              เฉพาะรุ่นที่มีแต่มือสอง
            </button>

            <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
              {partsQuery.isFetching && (
                <LoaderCircle aria-hidden className="size-3.5 animate-spin text-brand" />
              )}
              {data ? (
                <span aria-live="polite">
                  {total > 0
                    ? `พบ ${total.toLocaleString('th-TH')} รุ่น · แสดง ${rangeStart}–${rangeEnd}`
                    : 'ไม่พบรุ่นที่ตรงกัน'}
                </span>
              ) : null}
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="font-medium text-link hover:underline"
                >
                  ล้างตัวกรอง
                </button>
              )}
            </div>
          </div>

          {/* รายการอะไหล่พร้อมรูปและสเปกย่อ อยู่ในกล่องเลื่อนได้เพื่อไม่ให้ดันฟอร์มด้านล่างหลุดจอ */}
          <div
            className={cn(
              'max-h-[420px] overflow-y-auto rounded-xl border border-border bg-surface-2/40 p-2',
              partsQuery.isPlaceholderData && 'opacity-70 transition-opacity',
            )}
            aria-busy={partsQuery.isFetching}
          >
            {partsQuery.isError ? (
              <p role="alert" className="p-6 text-center text-sm text-err-fg">
                โหลดรายการอะไหล่ไม่สำเร็จ กรุณาลองใหม่
              </p>
            ) : partsQuery.isPending ? (
              <div
                className={cn('grid gap-2', layout === 'wide' ? 'sm:grid-cols-2' : 'grid-cols-1')}
              >
                {Array.from({ length: layout === 'wide' ? 6 : 4 }, (_, i) => (
                  <Skeleton key={i} className="h-20 rounded-lg" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center gap-2 p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  ไม่พบรุ่นอะไหล่ที่ตรงกับคำค้นหรือตัวกรอง
                </p>
                {hasActiveFilter && (
                  <Button type="button" variant="secondary" size="sm" onClick={resetFilters}>
                    แสดงอะไหล่ทั้งหมด
                  </Button>
                )}
              </div>
            ) : (
              <ul
                className={cn('grid gap-2', layout === 'wide' ? 'sm:grid-cols-2' : 'grid-cols-1')}
              >
                {items.map((option) => (
                  <li key={option.id}>
                    <button
                      type="button"
                      onClick={() => onChange(option)}
                      className="group flex h-full w-full items-center gap-3 rounded-lg border border-border bg-surface p-2.5 text-left transition-colors hover:border-brand hover:bg-brand-soft/30 focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <PartImage
                        src={option.imageUrl}
                        alt=""
                        category={option.categorySlug}
                        brand={option.brandName}
                        size={64}
                        className="size-15 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1">
                          {category === 'all' && (
                            <span className="text-[11px] font-medium text-muted-foreground">
                              {CATEGORY_LABELS[option.categorySlug]}
                            </span>
                          )}
                          {option.availability === 'used_only' && (
                            <Badge variant="used" className="h-4.5 px-1.5 text-[10px]">
                              มีแต่มือสอง
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-sm leading-snug font-medium text-foreground group-hover:text-brand">
                          {option.brandName} {option.model}
                        </p>
                        {option.chips.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {option.chips.slice(0, 3).map((chip) => (
                              <span
                                key={chip}
                                className="inline-flex h-4.5 items-center rounded-xs bg-surface-2 px-1.5 font-mono text-[11px] text-muted-foreground"
                              >
                                {chip}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 self-center pl-1">
                        <PartPriceText part={option} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* แบ่งหน้าเมื่อมีมากกว่า 1 หน้า */}
          {data && totalPages > 1 && (
            <nav
              aria-label="แบ่งหน้ารายการอะไหล่"
              className="flex items-center justify-between gap-2 text-xs"
            >
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft aria-hidden />
                ก่อนหน้า
              </Button>
              <span className="text-muted-foreground tabular-nums">
                หน้า {page} / {totalPages}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                ถัดไป
                <ChevronRight aria-hidden />
              </Button>
            </nav>
          )}
        </div>
      )}
    </fieldset>
  );
}
