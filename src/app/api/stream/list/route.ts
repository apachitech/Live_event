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
      orderBy = { startedAt: 'desc' };
    } else {
      // 'trending' / default: newest active streams appear immediately at the top
      orderBy = [{ startedAt: 'desc' }, { viewerCount: 'desc' }];
    }

    const streams = await prisma.stream.findMany({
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

    return NextResponse.json({ success: true, streams });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
