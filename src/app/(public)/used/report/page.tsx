import { MailWarning } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { z } from 'zod';

import { UsedReportForm } from '@/components/used/report-form';
import { Skeleton } from '@/components/ui/skeleton';
import { canUseCommunity } from '@/lib/email-verification';
import { requireUser } from '@/lib/session';
import { getEngineParts } from '@/server/queries/engine-parts';
import { getUsedPriceSets } from '@/server/queries/used';
import { todayInThailand } from '@/server/used/stats';

export const metadata: Metadata = {
  title: 'รายงานราคามือสอง · BuildCheck',
  robots: { index: false },
};

// /used/report สำหรับสมาชิก (Proxy ส่งผู้เยี่ยมชมไปหน้าเข้าสู่ระบบก่อน และหน้านี้ตรวจซ้ำ)

async function ReportContent({
  searchParams,
}: {
  searchParams: PageProps<'/used/report'>['searchParams'];
}) {
  const user = await requireUser();
  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const partId = Number(one(params.part));
  // ค่าที่ส่งมาจากหน้าจัดสเปกเป็นแค่ค่าตั้งต้นในฟอร์ม ผู้ใช้แก้ได้ และเซิร์ฟเวอร์ตรวจซ้ำตอนส่งรายงาน
  const prefill = prefillSchema.parse({ price: one(params.price), grade: one(params.grade) });
  const [part] = Number.isInteger(partId) && partId > 0 ? await getEngineParts([partId]) : [];
  const usedSets =
    part?.isActive && part.availability === 'used_only' ? await getUsedPriceSets([part.id]) : null;
  const usedStatB = part && usedSets ? usedSets[part.id]?.B : undefined;

  if (!canUseCommunity(user)) {
    return (
      <div className="mt-5 flex max-w-2xl items-start gap-3 rounded-xl border border-warn-border bg-warn-soft p-4">
        <MailWarning aria-hidden className="mt-0.5 size-5 shrink-0 text-warn-fg" />
        <p className="text-sm">
          กรุณายืนยันอีเมลก่อนรายงานราคา เพื่อกันสแปมราคา{' '}
          <Link href="/me/settings" className="text-link underline">
            ไปที่ตั้งค่าบัญชี
          </Link>
        </p>
      </div>
    );
  }

  return (
    <UsedReportForm
      today={todayInThailand()}
      initialPrice={prefill.price}
      initialGrade={prefill.grade}
      initialPart={
        part?.isActive
          ? {
              id: part.id,
              slug: part.slug,
              model: part.model,
              brandName: part.brandName,
              categorySlug: part.categorySlug,
              price: part.price,
              imageUrl: part.imageUrl,
              availability: part.availability,
              chips: part.chips,
              usedPrice: usedStatB
                ? { median: usedStatB.median, source: usedStatB.source }
                : undefined,
            }
          : null
      }
    />
  );
}

const prefillSchema = z.object({
  price: z.coerce.number().int().min(1).max(1_000_000).nullable().catch(null).default(null),
  grade: z.enum(['A', 'B', 'C']).catch('B').default('B'),
});

export default function UsedReportPage({ searchParams }: PageProps<'/used/report'>) {
  return (
    <main className="container mx-auto px-4 py-6">
      <h1 className="t-h1">รายงานราคามือสอง</h1>
      <p className="mt-1 max-w-3xl text-muted-foreground">
        บอกราคาที่คุณเห็นประกาศหรือซื้อขายจริง แอดมินจะตรวจก่อนนำไปคำนวณราคากลาง
        ระบบไม่แสดงชื่อผู้รายงานบนหน้าสาธารณะ
      </p>
      <Suspense fallback={<Skeleton className="mt-5 h-96 max-w-4xl" />}>
        <ReportContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
