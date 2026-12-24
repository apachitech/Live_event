import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const placement = searchParams.get('placement');

    const normalizedPlacement = placement ? placement.toUpperCase() : null;
    const whereClause: any = { active: true };
    if (normalizedPlacement && normalizedPlacement !== 'ALL') {
      whereClause.placement = normalizedPlacement;
    }

    if (normalizedPlacement === 'PRE_ROLL') {
      const [allPreRollAds, preRollSetting] = await Promise.all([
        prisma.advertisement.findMany({
          where: { active: true, placement: 'PRE_ROLL' },
          select: {
            id: true,
            title: true,
            description: true,
            mediaType: true,
            imageUrl: true,
            videoUrl: true,
            targetUrl: true,
            ctaText: true,
            badge: true,
            placement: true,
            durationSeconds: true,
            skipOffsetSeconds: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        prisma.platformSetting.findUnique({
          where: { key: 'AD_PREROLL_PLAYBACK_CONFIG' },
        }),
      ]);

      let maxAdsToPlay = 1;
      let selectedAdIds: string[] = [];

      if (preRollSetting?.value) {
        try {
          const parsed = JSON.parse(preRollSetting.value);
          const rawMax = parseInt(String(parsed?.maxAdsToPlay ?? 1), 10);
          maxAdsToPlay = Number.isNaN(rawMax) ? 1 : Math.max(0, Math.min(10, rawMax));
          selectedAdIds = Array.isArray(parsed?.selectedAdIds)
            ? Array.from(new Set(parsed.selectedAdIds.map(String).filter(Boolean)))
            : [];
        } catch {}
      }

      if (maxAdsToPlay === 0) {
        return NextResponse.json(
          {
            success: true,
            ads: [],
            playbackConfig: { maxAdsToPlay: 0, selectedAdIds },
          },
          { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
        );
      }

      let orderedAds = allPreRollAds;
      if (selectedAdIds.length > 0) {
        const adMap = new Map(allPreRollAds.map((ad) => [ad.id, ad]));
        orderedAds = selectedAdIds
          .map((id) => adMap.get(id))
          .filter((ad): ad is NonNullable<typeof ad> => Boolean(ad));
      }

      const finalAds = orderedAds.slice(0, maxAdsToPlay);

      return NextResponse.json(
        {
          success: true,
          ads: finalAds,
          playbackConfig: { maxAdsToPlay, selectedAdIds },
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
      );
    }

    const ads = await prisma.advertisement.findMany({
      where: whereClause,
      select: {
        id: true,
        title: true,
        description: true,
        mediaType: true,
        imageUrl: true,
        videoUrl: true,
        targetUrl: true,
        ctaText: true,
        badge: true,
        placement: true,
        durationSeconds: true,
        skipOffsetSeconds: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return NextResponse.json(
      { success: true, ads },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { id, event } = body;

    if (!id || !['click', 'impression'].includes(event)) {
      return NextResponse.json({ error: 'Valid ad ID and event required' }, { status: 400 });
    }

    if (event === 'click') {
      await prisma.advertisement.update({
        where: { id },
        data: { clicks: { increment: 1 } },
      });
    } else if (event === 'impression') {
      await prisma.advertisement.update({
        where: { id },
        data: { impressions: { increment: 1 } },
      });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
