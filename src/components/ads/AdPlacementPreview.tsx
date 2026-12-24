'use client';

import React, { useState, useEffect } from 'react';
import {
  ExternalLink,
  Volume2,
  VolumeX,
  FastForward,
  Radio,
  Megaphone,
  X,
  Sparkles,
  Film,
  MessageSquare,
} from 'lucide-react';
import type { AdPlacementType } from './AdPlacement';

export interface PreviewAdInput {
  id?: string;
  title: string;
  description?: string | null;
  mediaType: 'IMAGE' | 'VIDEO';
  imageUrl?: string | null;
  videoUrl?: string | null;
  targetUrl?: string;
  ctaText?: string | null;
  badge?: string | null;
  placement: AdPlacementType;
  durationSeconds?: number | null;
  skipOffsetSeconds?: number | null;
}

interface AdPlacementPreviewProps {
  ad: PreviewAdInput;
  compact?: boolean;
  interactive?: boolean;
}

const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800';

export default function AdPlacementPreview({
  ad,
  compact = false,
  interactive = false,
}: AdPlacementPreviewProps) {
  const duration = ad.durationSeconds || 15;
  const skipOffset =
    ad.skipOffsetSeconds !== undefined && ad.skipOffsetSeconds !== null ? ad.skipOffsetSeconds : 5;

  const [muted, setMuted] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [skipTimer, setSkipTimer] = useState(skipOffset);
  const [canSkip, setCanSkip] = useState(skipOffset === 0);

  useEffect(() => {
    setDismissed(false);
    setCanSkip(skipOffset === 0);
    setSkipTimer(skipOffset);
  }, [ad.placement, skipOffset, ad.id]);

  useEffect(() => {
    if (!interactive || ad.placement !== 'PRE_ROLL' || canSkip) return;
    const timer = setInterval(() => {
      setSkipTimer((prev) => {
        if (prev <= 1) {
          setCanSkip(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [interactive, ad.placement, canSkip]);

  const badge = (ad.badge || 'SPONSORED').trim() || 'SPONSORED';
  const title = (ad.title || 'Campaign Title').trim() || 'Campaign Title';
  const description = (ad.description || '').trim();
  const cta = (ad.ctaText || 'Learn More').trim() || 'Learn More';
  const imageSrc = (ad.imageUrl || '').trim() || FALLBACK_IMAGE;
  const hasVideo = ad.mediaType === 'VIDEO' && Boolean(ad.videoUrl?.trim());

  const renderMedia = (className: string, autoPlay = interactive) =>
    hasVideo ? (
      <video
        src={ad.videoUrl!}
        autoPlay={autoPlay}
        loop
        muted={muted}
        playsInline
        poster={imageSrc}
        className={className}
      />
    ) : (
      <img
        src={imageSrc}
        alt={title}
        className={className}
        onError={(e: any) => {
          e.currentTarget.src = FALLBACK_IMAGE;
        }}
      />
    );

  // 1. HEADER_TOP — Sticky top bar above navbar wireframe
  if (ad.placement === 'HEADER_TOP') {
    return (
      <div className={`w-full rounded-xl overflow-hidden border border-white/10 bg-[#0b0c14] shadow-lg ${compact ? 'text-[10px]' : 'text-xs'}`}>
        {/* Actual Ad Marquee Bar */}
        {!dismissed ? (
          <div className="w-full bg-gradient-to-r from-brandPurple/95 via-pink-600/95 to-purple-900/95 text-white px-2.5 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-black/40 border border-white/20 text-[8px] font-black uppercase tracking-wider text-pink-300">
                {badge}
              </span>
              <span className="truncate font-bold text-[10px] sm:text-[11px]">
                {title}
                {description && (
                  <span className="opacity-85 font-normal hidden sm:inline"> — {description}</span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="px-2 py-0.5 rounded-full bg-white text-purple-900 text-[9px] font-black flex items-center gap-1">
                <span>{cta}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
              {interactive && (
                <button
                  type="button"
                  onClick={() => setDismissed(true)}
                  className="p-0.5 rounded-full text-white/80 hover:text-white hover:bg-black/20"
                  title="Test dismiss"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="px-3 py-1.5 bg-surfaceLight/50 text-center text-[10px] text-gray-400">
            Banner dismissed for this ad ID.{' '}
            <button type="button" onClick={() => setDismissed(false)} className="text-pink-400 underline font-bold">
              Restore
            </button>
          </div>
        )}

        {/* Mini Site Navbar Context Wireframe */}
        <div className="px-3 py-2 bg-[#121320] border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-4 h-4 rounded-md bg-gradient-to-tr from-brandPurple to-brandPink inline-block" />
            <span className="text-[10px] font-black text-white/80">PulseStream</span>
            <span className="text-[9px] text-gray-500 hidden sm:inline">Live • Explore • VODs</span>
          </div>
          <span className="px-2 py-0.5 rounded bg-white/5 text-[8px] text-gray-400">Top Bar (All Pages)</span>
        </div>

        {/* Mini Page Body Wireframe */}
        <div className={`p-3 grid grid-cols-3 gap-2 ${compact ? 'h-16' : 'h-24'}`}>
          <div className="rounded-lg bg-white/[0.03] border border-white/5" />
          <div className="rounded-lg bg-white/[0.03] border border-white/5" />
          <div className="rounded-lg bg-white/[0.03] border border-white/5" />
        </div>
      </div>
    );
  }

  // 2. PRE_ROLL — Full video player layer with countdown & skip
  if (ad.placement === 'PRE_ROLL') {
    return (
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/15 shadow-xl flex flex-col justify-between">
        {renderMedia('absolute inset-0 w-full h-full object-cover')}
        <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/75 pointer-events-none" />

        {/* Top Bar */}
        <div className="relative z-10 p-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0 px-2 py-0.5 rounded-full bg-yellow-500 text-black text-[9px] font-black uppercase shadow">
              {badge} • {duration}s
            </span>
            <span className="text-[11px] font-bold text-white drop-shadow truncate">
              {title}
            </span>
          </div>
          <span className="shrink-0 px-2.5 py-1 rounded-lg bg-white text-black text-[9px] font-black flex items-center gap-1 shadow">
            <span>{cta}</span>
            <ExternalLink className="w-2.5 h-2.5" />
          </span>
        </div>

        {/* Bottom Controls */}
        <div className="relative z-10 p-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="p-1.5 rounded-lg bg-black/70 border border-white/15 text-white hover:bg-black transition"
            title={muted ? 'Unmute preview' : 'Mute preview'}
          >
            {muted ? <VolumeX className="w-3 h-3 text-pink-400" /> : <Volume2 className="w-3 h-3 text-emerald-400" />}
          </button>

          {interactive && canSkip ? (
            <button
              type="button"
              onClick={() => {
                setCanSkip(false);
                setSkipTimer(skipOffset);
              }}
              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-brandPurple to-brandPink text-white text-[10px] font-black flex items-center gap-1 shadow"
            >
              <span>Skip Ad</span>
              <FastForward className="w-3 h-3" />
            </button>
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-black/75 text-gray-200 text-[9px] font-bold border border-white/15">
              {skipOffset === 0 ? 'Skip Ad ⏭' : `Skip in ${interactive ? skipTimer : skipOffset}s`}
            </span>
          )}
        </div>
      </div>
    );
  }

  // 3. PLAYER_OVERLAY — Lower-third bar over live stream player
  if (ad.placement === 'PLAYER_OVERLAY') {
    return (
      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-gradient-to-tr from-[#130d24] via-[#0c0d16] to-[#1a0d22] border border-white/15 shadow-xl flex flex-col justify-between p-2.5">
        {/* Live Stream Background Wireframe */}
        <div className="flex items-center justify-between relative z-10">
          <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[8px] font-black uppercase flex items-center gap-1 shadow">
            <Radio className="w-2.5 h-2.5 animate-pulse" />
            <span>LIVE</span>
          </span>
          <span className="px-2 py-0.5 rounded bg-black/50 text-gray-300 text-[8px] font-semibold">
            Video Player Lower-Third
          </span>
        </div>

        {/* Lower-third Ad Bar */}
        <div className="relative z-10">
          {!dismissed ? (
            <div className="p-2 rounded-xl bg-black/85 backdrop-blur-md border border-white/20 flex items-center justify-between gap-2 shadow-2xl">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={imageSrc}
                  alt={title}
                  className="w-8 h-8 rounded-lg object-cover bg-black border border-white/10 shrink-0"
                  onError={(e: any) => {
                    e.currentTarget.src = FALLBACK_IMAGE;
                  }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span className="px-1 py-0.2 rounded bg-pink-500/25 text-pink-300 text-[7px] font-black uppercase shrink-0">
                      {badge}
                    </span>
                    <h4 className="text-[10px] font-bold text-white truncate">{title}</h4>
                  </div>
                  {description && (
                    <p className="text-[9px] text-gray-300 truncate">{description}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span className="px-2 py-1 rounded-lg bg-gradient-to-r from-brandPurple to-brandPink text-white text-[9px] font-bold">
                  {cta}
                </span>
                {interactive && (
                  <button
                    type="button"
                    onClick={() => setDismissed(true)}
                    className="p-0.5 text-gray-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setDismissed(false)}
                className="text-[10px] text-pink-400 font-bold underline"
              >
                Reset Overlay Preview
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 4. STREAM_CHAT — Pinned sponsor card at top of chat panel
  if (ad.placement === 'STREAM_CHAT') {
    return (
      <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-[#10111a] shadow-lg flex flex-col">
        {/* Mini Chat Header */}
        <div className="px-3 py-1.5 bg-[#151726] border-b border-white/5 flex items-center justify-between text-[9px] font-bold text-gray-300">
          <span className="flex items-center gap-1">
            <MessageSquare className="w-3 h-3 text-brandPurple" />
            <span>Stream Chat</span>
          </span>
          <span className="text-gray-500">Pinned Top Card</span>
        </div>

        {/* Pinned Ad Card */}
        <div className="p-2.5 space-y-2">
          <div className="p-2.5 rounded-xl bg-surfaceLight/80 border border-brandPurple/40 shadow space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="px-1.5 py-0.5 rounded bg-brandPurple/20 text-brandPurple text-[8px] font-black uppercase">
                {badge}
              </span>
              <span className="text-[9px] text-gray-500">✕</span>
            </div>
            <div className="flex items-center gap-2">
              <img
                src={imageSrc}
                alt={title}
                className="w-9 h-9 rounded-lg object-cover bg-black border border-white/10 shrink-0"
                onError={(e: any) => {
                  e.currentTarget.src = FALLBACK_IMAGE;
                }}
              />
              <div className="min-w-0 flex-1">
                <h4 className="text-[11px] font-bold text-white truncate">{title}</h4>
                <p className="text-[9px] text-gray-300 line-clamp-1">
                  {description || 'Promoted link pinned above live chat.'}
                </p>
              </div>
            </div>
            <div className="w-full py-1 rounded-lg bg-gradient-to-r from-brandPurple to-brandPink text-white text-[9px] font-bold flex items-center justify-center gap-1">
              <span>{cta}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </div>
          </div>

          {/* Sample Chat Messages Context */}
          <div className="space-y-1 px-1 opacity-60 text-[9px]">
            <div className="truncate"><span className="text-purple-400 font-bold">Alex:</span> <span className="text-gray-400">Loving this stream!</span></div>
            <div className="truncate"><span className="text-pink-400 font-bold">Maya:</span> <span className="text-gray-400">Just dropped 50 tokens</span></div>
          </div>
        </div>
      </div>
    );
  }

  // 5. DIRECTORY & VOD_DIRECTORY — Horizontal showcase banner inside directory context
  if (ad.placement === 'DIRECTORY' || ad.placement === 'VOD_DIRECTORY') {
    const isVod = ad.placement === 'VOD_DIRECTORY';
    return (
      <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-[#0d0e17] shadow-lg">
        {/* Mini Page Header Context */}
        <div className="px-3 py-1.5 bg-[#151726] border-b border-white/5 flex items-center justify-between text-[9px] text-gray-400">
          <span className="flex items-center gap-1 font-bold text-gray-200">
            {isVod ? <Film className="w-3 h-3 text-purple-400" /> : <Radio className="w-3 h-3 text-red-400" />}
            <span>{isVod ? 'VOD & Replay Library (/vods)' : 'Live Stream Directory (/)'}</span>
          </span>
          <span>Hero Showcase Billboard</span>
        </div>

        <div className="p-2.5 space-y-2.5">
          {/* Actual Banner */}
          <div className="rounded-xl border border-brandPurple/30 bg-gradient-to-r from-purple-950/50 via-surface to-surface p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative w-16 h-12 sm:w-20 sm:h-14 rounded-lg overflow-hidden bg-black border border-white/10 shrink-0">
                {renderMedia('w-full h-full object-cover')}
              </div>
              <div className="min-w-0 space-y-0.5">
                <span className="inline-block px-1.5 py-0.2 rounded-full bg-brandPurple/20 border border-brandPurple/30 text-[8px] font-black uppercase text-pink-300">
                  {badge}
                </span>
                <h4 className="text-[11px] font-black text-white truncate">{title}</h4>
                {description && <p className="text-[9px] text-gray-300 line-clamp-1">{description}</p>}
              </div>
            </div>
            <span className="shrink-0 btn-glow-purple px-2.5 py-1.5 rounded-lg text-[9px] font-black text-white flex items-center gap-1 shadow">
              <span>{cta}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </span>
          </div>

          {/* Mini Cards Grid Wireframe */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="h-6 rounded bg-white/[0.04] border border-white/5" />
            <div className="h-6 rounded bg-white/[0.04] border border-white/5" />
            <div className="h-6 rounded bg-white/[0.04] border border-white/5" />
          </div>
        </div>
      </div>
    );
  }

  // 6. FEED — Vertical Explore Swipe Feed Ad Slide
  if (ad.placement === 'FEED') {
    return (
      <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-[#090a10] p-2.5 flex justify-center">
        <div className={`relative w-full ${compact ? 'max-w-[210px] aspect-[9/14]' : 'max-w-[260px] aspect-[9/16]'} rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl`}>
          {renderMedia('absolute inset-0 w-full h-full object-cover')}
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/35 to-black/55 pointer-events-none" />

          {/* Top Badge */}
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between z-10">
            <span className="px-2 py-0.5 rounded-full bg-tokenGold text-black text-[8px] font-black uppercase flex items-center gap-1 shadow">
              <Megaphone className="w-2.5 h-2.5" />
              <span>{badge}</span>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-black/60 text-white/80 text-[8px] font-semibold">
              Explore Feed
            </span>
          </div>

          {/* Bottom Content */}
          <div className="absolute inset-x-2.5 bottom-3 z-10 space-y-1.5">
            <h4 className="text-xs font-black text-white leading-tight line-clamp-2 drop-shadow">
              {title}
            </h4>
            <p className="text-[9px] text-gray-300 line-clamp-2">
              {description || 'Featured partner promotion & community perk.'}
            </p>
            <div className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-brandPurple to-brandPink text-white text-[9px] font-black shadow-lg">
              <span>{cta}</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 7. WATCH — Watch Page Companion Card beneath stream info
  return (
    <div className="w-full rounded-xl overflow-hidden border border-white/10 bg-[#0d0e17] shadow-lg">
      {/* Mini Watch Room Wireframe */}
      <div className="px-3 py-1.5 bg-[#151726] border-b border-white/5 flex items-center justify-between text-[9px] text-gray-400">
        <span className="font-bold text-gray-200">Watch Room (/watch/...)</span>
        <span>Companion Card</span>
      </div>

      <div className="p-2.5 grid grid-cols-12 gap-2">
        {/* Left Column: Mini Player + Companion Ad Card */}
        <div className="col-span-8 space-y-2">
          <div className="h-8 rounded-lg bg-gradient-to-r from-purple-950/60 to-black border border-white/10 flex items-center px-2">
            <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[7px] font-black uppercase">LIVE</span>
            <span className="ml-2 text-[8px] text-gray-400 truncate">Stream Player &amp; Creator Info</span>
          </div>

          {/* Actual Companion Ad Card */}
          <div className="rounded-xl border border-surfaceBorder bg-surfaceLight/60 p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="px-1.5 py-0.2 rounded-full bg-pink-500/20 text-pink-400 border border-pink-500/30 text-[7px] font-black uppercase">
                {badge}
              </span>
              <span className="text-[7px] text-gray-400 flex items-center gap-0.5">
                <Sparkles className="w-2 h-2 text-tokenGold" />
                <span>Sponsored</span>
              </span>
            </div>
            <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black border border-white/10">
              {renderMedia('w-full h-full object-cover')}
            </div>
            <div>
              <h4 className="text-[10px] font-bold text-white truncate">{title}</h4>
              {description && <p className="text-[8px] text-gray-400 line-clamp-1">{description}</p>}
            </div>
            <div className="w-full py-1 rounded-lg bg-gradient-to-r from-brandPurple to-brandPink text-white text-[8px] font-bold flex items-center justify-center gap-1">
              <span>{cta}</span>
              <ExternalLink className="w-2 h-2" />
            </div>
          </div>
        </div>

        {/* Right Column: Mini Chat Wireframe */}
        <div className="col-span-4 rounded-lg bg-white/[0.03] border border-white/5 p-1.5 flex flex-col justify-between">
          <span className="text-[7px] text-gray-500 font-bold">LIVE CHAT</span>
          <div className="space-y-1 opacity-50">
            <div className="h-2 rounded bg-white/10" />
            <div className="h-2 rounded bg-white/10 w-3/4" />
            <div className="h-2 rounded bg-white/10 w-5/6" />
          </div>
        </div>
      </div>
    </div>
  );
}
