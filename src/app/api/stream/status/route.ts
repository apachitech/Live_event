import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/auth';
import { logChangeData } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { streamId, status } = await req.json();

    const stream = await prisma.stream.findUnique({
      where: { id: streamId },
      include: { streamer: true },
    });

    if (!stream) {
      return NextResponse.json({ error: 'Stream not found' }, { status: 404 });
    }

    if (stream.streamer.userId !== session.userId && session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const updated = await prisma.stream.update({
      where: { id: streamId },
      data: {
        status,
        ...(status === 'LIVE' ? { startedAt: new Date(), endedAt: null } : {}),
        ...(status === 'ENDED' || status === 'OFFLINE' ? { endedAt: new Date() } : {}),
      },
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
    });

    // Hard copy stream status change data
    await logChangeData({
      actorUserId: session.userId,
      action: `STREAM_STATUS_${status}`,
      entityType: 'Stream',
      entityId: streamId,
      payload: {
        previousStatus: stream.status,
        newStatus: status,
        title: stream.title,
      },
    });

    const io = (globalThis as any).io || (global as any).io;
    if (io) {
      io.emit('stream_status_changed', { streamId, status, stream: updated });
      if (status === 'LIVE') {
        io.emit('stream_started', {
          streamId: updated.id,
          title: updated.title,
          streamerName: updated.streamer?.displayName || 'Streamer',
          stream: updated,
        });
      }
    }

    return NextResponse.json({ success: true, stream: updated });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
