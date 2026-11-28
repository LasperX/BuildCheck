import {
  CircuitBoard,
  Cpu,
  Fan,
  Gpu,
  HardDrive,
  type LucideIcon,
  MemoryStick,
  PcCase,
  PlugZap,
} from 'lucide-react';
import Image from 'next/image';

import type { CategorySlug } from '@/lib/parts/spec-fields';

export const CATEGORY_ICONS: Record<CategorySlug, LucideIcon> = {
  cpu: Cpu,
  motherboard: CircuitBoard,
  ram: MemoryStick,
  gpu: Gpu,
  storage: HardDrive,
  psu: PlugZap,
  case: PcCase,
  cooler: Fan,
};

// สีป้ายแทนรูปตามยี่ห้อ (โทนเข้ม ตัวอักษรขาว อ่านได้ทั้งโหมดสว่างและมืด)
// ยี่ห้อที่อยู่หมวดเดียวกันบ่อยใช้สีคนละกลุ่มให้แยกออกเมื่อวางติดกัน
//   CPU: AMD แดง · Intel ฟ้า
//   การ์ดจอและเมนบอร์ด: MSI ดำ · ASUS เขียวน้ำทะเล · Gigabyte ส้ม · ASRock น้ำตาล · Sapphire น้ำเงินเข้ม
// ไม่ใช้โทนม่วง เพราะม่วงหมายถึงมือสองทั้งเว็บ
const BRAND_TINTS: Record<string, string> = {
  amd: 'from-[#b3261e] to-[#5c1410]',
  intel: 'from-[#0b5cad] to-[#083566]',
  nvidia: 'from-[#3f7d0c] to-[#1f4206]',
  msi: 'from-[#3f3f46] to-[#18181b]',
  asus: 'from-[#0e7490] to-[#083344]',
  gigabyte: 'from-[#b4530a] to-[#5e2b05]',
  asrock: 'from-[#7c5a2a] to-[#3b2a12]',
  sapphire: 'from-[#1e3a8a] to-[#172554]',
};
const DEFAULT_TINT = 'from-[#475569] to-[#1e293b]';

/**
 * ย่อรูปผ่าน Next.js ได้เฉพาะไฟล์ในเว็บเอง (/uploads ตอนพัฒนา) และที่เก็บรูปของเรา (ตั้งใน next.config.ts)
 * ลิงก์รูปจากเว็บอื่นที่นำเข้าผ่าน CSV แสดงตรงตามเดิม เพราะไม่ได้อนุญาตให้ Next.js ไปดึงมาย่อ
 */
function canOptimize(src: string): boolean {
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  const origin = process.env.NEXT_PUBLIC_STORAGE_ORIGIN;
  return Boolean(origin) && src.startsWith(`${origin}/`);
}

/**
 * รูปอะไหล่ ถ้าแอดมินยังไม่ใส่รูปจะแสดงไอคอนของหมวดแทน
 * พื้นขาวเสมอ (ทั้งโหมดสว่างและมืด) เพราะรูปสินค้าส่วนใหญ่พื้นขาว รูปจะกลืนกับช่อง ไม่เห็นเป็นกล่องซ้อน
 * รูปพื้นโปร่งใสก็แสดงบนพื้นขาวได้สวยเหมือนกัน และใช้ object-contain ไม่ครอปส่วนของสินค้าทิ้ง
 */
export function PartImage({
  src,
  alt,
  category,
  size,
  className = '',
  zoom = false,
  eager = false,
  label,
  brand,
}: {
  src: string | null;
  alt: string;
  category: CategorySlug;
  /** ขนาดที่แสดง (px) ใช้เลือกขนาดรูปที่ย่อให้ ไม่ใช่ขนาดไฟล์ต้นฉบับ */
  size: number;
  className?: string;
  /** เอาเมาส์ชี้แล้วเห็นรูปใหญ่ ใช้กับรูปเล็กในหน้าจัดสเปก (เฉพาะอุปกรณ์ที่มีเมาส์) */
  zoom?: boolean;
  /** รูปที่เห็นทันทีตอนเปิดหน้า (แถวแรก) โหลดก่อน ไม่รอเลื่อนถึง */
  eager?: boolean;
  /** ชื่อรุ่น ใช้ทำป้ายแทนรูปเมื่อยังไม่มีรูป (เฉพาะช่องใหญ่อย่างการ์ดในคลังอะไหล่) */
  label?: string;
  /** ยี่ห้อ ใช้เลือกสีของป้ายแทนรูป */
  brand?: string;
}) {
  if (src) {
    const unoptimized = !canOptimize(src);
    const image = (
      <Image
        src={src}
        alt={alt}
        width={size}
        height={size}
        unoptimized={unoptimized}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        className={`rounded-md bg-white object-contain p-0.5 ring-1 ring-black/5 ${className}`}
      />
    );
    if (!zoom) return image;
    return (
      <span className="group/zoom relative flex shrink-0">
        {image}
        <span
          aria-hidden
          className="pointer-events-none invisible absolute top-0 left-full z-40 ml-3 size-60 scale-95 rounded-xl bg-white p-2 opacity-0 shadow-lg ring-1 ring-black/10 transition-[opacity,scale,visibility] duration-150 pointer-fine:group-hover/zoom:visible pointer-fine:group-hover/zoom:scale-100 pointer-fine:group-hover/zoom:opacity-100"
        >
          <Image
            src={src}
            alt=""
            width={240}
            height={240}
            unoptimized={unoptimized}
            className="size-full object-contain"
          />
        </span>
      </span>
    );
  }
  const Icon = CATEGORY_ICONS[category];
  if (label) {
    // ยังไม่มีรูป: ป้ายชื่อรุ่นตัวใหญ่ สีตามยี่ห้อ หน้ารายการจึงไม่เป็นไอคอนเทาซ้ำกันทั้งหน้า
    const tint = BRAND_TINTS[brand?.toLowerCase() ?? ''] ?? DEFAULT_TINT;
    return (
      <span
        className={`relative flex flex-col justify-between overflow-hidden rounded-md bg-linear-to-br p-3 text-white ring-1 ring-black/5 ${tint} ${className}`}
      >
        <span className="flex items-center justify-between gap-2 text-2xs font-semibold tracking-wide uppercase opacity-80">
          <span className="truncate">{brand}</span>
          <Icon aria-hidden className="size-4 shrink-0" />
        </span>
        <span className="line-clamp-3 text-base leading-tight font-bold break-words md:text-lg">
          {label}
        </span>
        <Icon
          aria-hidden
          className="pointer-events-none absolute -right-5 -bottom-5 size-24 opacity-10"
        />
      </span>
    );
  }
  if (brand) {
    // ช่องรูปเล็กที่ยังไม่มีรูป: ป้ายสีตามยี่ห้อพร้อมไอคอนหมวด แยกยี่ห้อออกทันทีไม่เป็นสีเทาซ้ำกัน
    const tint = BRAND_TINTS[brand.toLowerCase()] ?? DEFAULT_TINT;
    return (
      <span
        className={`relative flex flex-col items-center justify-center gap-0.5 overflow-hidden rounded-md bg-linear-to-br p-1 text-white ring-1 ring-black/5 ${tint} ${className}`}
      >
        <Icon aria-hidden style={{ width: size * 0.36, height: size * 0.36 }} />
        <span className="max-w-full truncate text-[10px] leading-tight font-semibold tracking-wide uppercase opacity-90">
          {brand}
        </span>
      </span>
    );
  }
  return (
    <span className={`grid place-items-center rounded-md bg-surface-2 text-subtle ${className}`}>
      <Icon aria-hidden style={{ width: size * 0.4, height: size * 0.4 }} />
    </span>
  );
}
