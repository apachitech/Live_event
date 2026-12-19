import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get('category');
    const search = searchParams.get('search');
    const sort = searchParams.get('sort') || 'trending';

    const isPostgres = (process.env.DATABASE_URL || '').trim().startsWith('postgres');
    const insensitiveMode = isPostgres ? { mode: 'insensitive' as const } : {};

    const whereClause: any = {
      status: { in: ['LIVE', 'PRIVATE', 'live', 'private'] },
    };

    if (category && category !== 'All') {
      whereClause.category = { contains: category, ...insensitiveMode };
    }

    if (search) {
      whereClause.OR = [
        { title: { contains: search, ...insensitiveMode } },
        { streamer: { displayName: { contains: search, ...insensitiveMode } } },
      ];
    }

    let orderBy: any;
    if (sort === 'viewers') {
      orderBy = { viewerCount: 'desc' };
    } else if (sort === 'tokens') {
      orderBy = { totalTokensEarned: 'desc' };
    } else if (sort === 'recent') {
      orderBy = { createdAt: 'desc' };
    } else {
      // 'trending' / default: use non-nullable createdAt in DB query to avoid PostgreSQL NULLS FIRST on startedAt
      orderBy = [{ createdAt: 'desc' }, { viewerCount: 'desc' }];
    }

    let streams = await prisma.stream.findMany({
      where: whereClause,
      include: {
        streamer: {
          include: {
            user: {
              select: { id: true, avatarUrl: true, username: true },
            },
          },
        },
        tipGoals: {
          where: { active: true },
          take: 1,
        },
      },
      orderBy,
      take: 50,
    });

    // Defensive filter: never expose legacy demo/mock streams on the Live Directory
    const DEMO_TITLES = new Set([
      '🔥 Friday Cyber Night - Chill Beats & Ranked Matches',
      '🎨 Digital Art Workshop: Sci-Fi Character Concept',
    ]);
    const DEMO_URLS = new Set([
      'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      'https://vjs.zencdn.net/v/oceans.mp4',
    ]);
    streams = streams.filter((s) => {
      if (DEMO_TITLES.has(s.title)) return false;
      if (s.externalStreamUrl && DEMO_URLS.has(s.externalStreamUrl)) return false;
      return true;
    });

    // For 'trending' and 'recent', sort newest startedAt (falling back to createdAt) first
    if (sort === 'trending' || sort === 'recent') {
      streams = streams.sort((a, b) => {
        const aTime = new Date(a.startedAt || a.createdAt).getTime();
        const bTime = new Date(b.startedAt || b.createdAt).getTime();
        return bTime - aTime;
      });
    }

    return NextResponse.json(
      { success: true, streams },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          Pragma: 'no-cache',
          Expires: '0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
