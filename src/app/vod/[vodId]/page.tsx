'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Hls from 'hls.js';
import { useAuth } from '@/context/AuthContext';
import SendTipModal from '@/components/stream/SendTipModal';
import VodCrudModal from '@/components/vod/VodCrudModal';
import {
  Film,
  Play,
  Lock,
  Coins,
  Clock,
  Eye,
  ArrowLeft,
  Video,
  Share2,
  CheckCircle,
  AlertCircle,
  Sparkles,
  Edit,
  Trash2,
  X,
  ExternalLink,
  Volume2,
  VolumeX,
  FastForward,
} from 'lucide-react';

export default function SingleVodWatchPage() {
  const params = useParams();
  const router = useRouter();
  const vodId = params?.vodId as string;
  const { user, openPurchaseModal, refreshUser } = useAuth();

  const [vod, setVod] = useState<any>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockSuccess, setUnlockSuccess] = useState(false);
  const [unlockFeedback, setUnlockFeedback] = useState<string | null>(null);
  const [isTipModalOpen, setIsTipModalOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);

  // Free VOD Pre-Roll Ad Queue State (Admin-controlled count & selection)
  const [preRollChecking, setPreRollChecking] = useState(true);
  const [preRollQueue, setPreRollQueue] = useState<any[]>([]);
  const [preRollIndex, setPreRollIndex] = useState(0);
  const [preRollActive, setPreRollActive] = useState(false);
  const [preRollTotalDuration, setPreRollTotalDuration] = useState(15);
  const [preRollTimeLeft, setPreRollTimeLeft] = useState(0);
  const [skipCountdown, setSkipCountdown] = useState(0);
  const [canSkip, setCanSkip] = useState(false);
  const [preRollMuted, setPreRollMuted] = useState(true);
  const [preRollVideoError, setPreRollVideoError] = useState(false);
  const [preRollAutoplayBlocked, setPreRollAutoplayBlocked] = useState(false);

  const preRollAd = preRollQueue[preRollIndex] || null;
  const isAdBlocking = preRollChecking || preRollActive;
  const isAdBlockingRef = useRef(isAdBlocking);
  useEffect(() => {
    isAdBlockingRef.current = isAdBlocking;
  }, [isAdBlocking]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const preRollVideoRef = useRef<HTMLVideoElement>(null);
  const preRollAdvanceRef = useRef<() => void>(() => {});
  const preRollImpressedRef = useRef<string | null>(null);

  const advancePreRoll = useCallback(() => {
    setPreRollVideoError(false);
    setPreRollAutoplayBlocked(false);
    setPreRollIndex((prevIdx) => {
      if (prevIdx + 1 < preRollQueue.length) {
        return prevIdx + 1;
      }
      setPreRollActive(false);
      return prevIdx;
    });
  }, [preRollQueue.length]);

  useEffect(() => {
    preRollAdvanceRef.current = advancePreRoll;
  }, [advancePreRoll]);

  useEffect(() => {
    if (!vodId) return;

    fetch(`/api/vod/${vodId}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.vod) {
          setVod(data.vod);
          setIsUnlocked(data.isUnlocked);
          setIsOwner(data.isOwner);
          setPreRollChecking(data.vod.priceTokens === 0 && Boolean(data.isUnlocked));
        } else {
          setPreRollChecking(false);
          setError(data.error || 'VOD not found');
        }
      })
      .catch((e) => {
        setPreRollChecking(false);
        setError(e.message);
      })
      .finally(() => setLoading(false));
  }, [vodId]);

  // Fetch Admin-configured PRE_ROLL ad queue for all FREE VODs (priceTokens === 0)
  useEffect(() => {
    if (!vod?.id || !isUnlocked) return;

    if (vod.priceTokens > 0) {
      setPreRollChecking(false);
      setPreRollActive(false);
      setPreRollQueue([]);
      setPreRollIndex(0);
      return;
    }

    let cancelled = false;
    setPreRollChecking(true);
    preRollImpressedRef.current = null;

    fetch(`/api/ads/public?placement=PRE_ROLL&_t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success && Array.isArray(data.ads) && data.ads.length > 0) {
          setPreRollQueue(data.ads);
          setPreRollIndex(0);
          setPreRollVideoError(false);
          setPreRollAutoplayBlocked(false);
          setPreRollActive(true);
        } else {
          setPreRollQueue([]);
          setPreRollIndex(0);
          setPreRollActive(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreRollQueue([]);
          setPreRollIndex(0);
          setPreRollActive(false);
        }
      })
      .finally(() => {
        if (!cancelled) setPreRollChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [vod?.id, vod?.priceTokens, isUnlocked]);

  // Configure timers & log impression whenever current pre-roll ad in the queue changes
  useEffect(() => {
    if (!preRollActive || !preRollAd) return;

    const duration = Math.max(5, Number(preRollAd.durationSeconds) || 15);
    const skipOffset =
      preRollAd.skipOffsetSeconds !== undefined && preRollAd.skipOffsetSeconds !== null
        ? Math.max(0, Number(preRollAd.skipOffsetSeconds))
        : 5;

    setPreRollTotalDuration(duration);
    setPreRollTimeLeft(duration);
    setSkipCountdown(skipOffset);
    setCanSkip(skipOffset === 0);
    setPreRollVideoError(false);
    setPreRollAutoplayBlocked(false);

    const impKey = `${preRollIndex}:${preRollAd.id}`;
    if (preRollImpressedRef.current !== impKey) {
      preRollImpressedRef.current = impKey;
      fetch('/api/ads/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: preRollAd.id, event: 'impression' }),
      }).catch(() => {});
    }
  }, [preRollActive, preRollIndex, preRollAd]);

  // Initialize PRE_ROLL video playback (HLS .m3u8 + MP4/WebM)
  useEffect(() => {
    if (!preRollActive || !preRollAd || preRollAd.mediaType !== 'VIDEO' || !preRollAd.videoUrl || preRollVideoError) {
      return;
    }

    const video = preRollVideoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    const isHls = preRollAd.videoUrl.includes('.m3u8');

    const tryPlay = () => {
      const p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => setPreRollAutoplayBlocked(true));
      }
    };

    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.loadSource(preRollAd.videoUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = preRollAd.videoUrl;
            tryPlay();
          } else {
            setPreRollVideoError(true);
          }
        }
      });
    } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = preRollAd.videoUrl;
      video.addEventListener('loadedmetadata', tryPlay, { once: true });
      if (video.readyState >= 1) tryPlay();
    } else {
      video.src = preRollAd.videoUrl;
      tryPlay();
    }

    return () => {
      if (hls) hls.destroy();
    };
  }, [preRollActive, preRollAd, preRollVideoError]);

  // Countdown timer for PRE_ROLL ad & Skip button
  useEffect(() => {
    if (!preRollActive || preRollAutoplayBlocked || !preRollAd) return;

    const interval = setInterval(() => {
      setPreRollTimeLeft((prev) => {
        if (prev <= 1) {
          preRollAdvanceRef.current();
          return 0;
        }
        return prev - 1;
      });
      setSkipCountdown((prev) => {
        if (prev <= 1) {
          setCanSkip(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [preRollActive, preRollAutoplayBlocked, preRollIndex, preRollAd]);

  // Video playback initialization for unlocked VODs (attaches media once; pause/resume handled separately)
  useEffect(() => {
    if (!isUnlocked || !vod?.videoUrl) return;

    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    const isHls = vod.videoUrl.includes('.m3u8');

    const playIfAllowed = () => {
      if (isAdBlockingRef.current) {
        video.muted = true;
        video.pause();
      } else {
        video.muted = false;
        video.play().catch(() => {
          video.muted = true;
          video.play().catch(() => { });
        });
      }
    };

    if (isHls && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.loadSource(vod.videoUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, playIfAllowed);
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal && video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = vod.videoUrl;
          playIfAllowed();
        }
      });
    } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = vod.videoUrl;
      video.addEventListener('loadedmetadata', playIfAllowed, { once: true });
      if (video.readyState >= 1) playIfAllowed();
    } else {
      video.src = vod.videoUrl;
      playIfAllowed();
    }

    return () => {
      if (hls) hls.destroy();
    };
  }, [isUnlocked, vod?.videoUrl]);

  // Pause & mute main VOD while pre-roll ads are checking/playing; auto-resume when ads finish
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !isUnlocked || !vod?.videoUrl) return;

    if (isAdBlocking) {
      video.muted = true;
      video.pause();
    } else {
      video.muted = false;
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => { });
      });
    }
  }, [isAdBlocking, isUnlocked, vod?.videoUrl]);

  const handleUnlock = async () => {
    if (!user) {
      alert('Please log in to unlock this video recording.');
      return;
    }

    if ((user.wallet?.balance ?? 0) < vod.priceTokens) {
      openPurchaseModal();
      return;
    }

    setUnlocking(true);
    setUnlockFeedback(null);
    try {
      const res = await fetch(`/api/vod/${vod.id}/unlock`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.isUnlocked) {
        setIsUnlocked(true);
        setUnlockSuccess(true);
        if (data.tokensDeducted > 0) {
          setUnlockFeedback(
            `✨ Video unlocked successfully! ${data.tokensDeducted} Tokens have been deducted from your wallet balance.`
          );
        } else {
          setUnlockFeedback(data.message || 'Video unlocked successfully!');
        }
        // Immediately refresh user wallet balance in AuthContext and Navbar
        await refreshUser();
      } else {
        if (data.insufficientFunds || (user.wallet?.balance ?? 0) < vod.priceTokens) {
          openPurchaseModal();
        }
        alert(data.error || 'Failed to unlock video');
      }
    } catch (err: any) {
      alert(err.message);
    } finally {
      setUnlocking(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-20 text-center">
        <div className="w-12 h-12 border-4 border-brandPurple border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-xs text-gray-400">Loading video replay...</p>
      </div>
    );
  }

  if (error || !vod) {
    return (
      <div className="max-w-md mx-auto my-20 p-8 rounded-3xl glass-panel text-center border border-surfaceBorder">
        <Film className="w-12 h-12 text-red-400 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-white mb-2">Video Unavailable</h2>
        <p className="text-xs text-gray-400 mb-6">{error || 'This video could not be loaded.'}</p>
        <Link href="/vods" className="btn-glow-purple px-5 py-2.5 rounded-xl text-xs font-bold text-white inline-block">
          Return to VOD Library
        </Link>
      </div>
    );
  }

  const userBalance = user?.wallet?.balance ?? 0;
  const hasEnoughTokens = userBalance >= vod.priceTokens;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-fade-in">
      {/* Navigation Breadcrumb & Balance */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-400">
        <div className="flex items-center gap-2">
          <Link href="/vods" className="flex items-center gap-1 hover:text-white transition">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to VOD Library</span>
          </Link>
          <span>/</span>
          <span className="text-gray-200 font-semibold truncate max-w-sm">{vod.title}</span>
        </div>

        {user && (
          <div className="flex items-center gap-2 self-start sm:self-auto px-3 py-1.5 rounded-xl bg-surfaceLight border border-surfaceBorder text-gray-300">
            <Coins className="w-3.5 h-3.5 text-tokenGold" />
            <span>Your Wallet:</span>
            <span className="text-tokenGold font-black">{userBalance} Tokens</span>
            {!hasEnoughTokens && !isUnlocked && (
              <button
                onClick={openPurchaseModal}
                className="ml-1 text-[11px] font-bold text-amber-400 hover:text-amber-300 underline"
              >
                Recharge
              </button>
            )}
          </div>
        )}
      </div>

      {/* Unlock Success Notification Toast */}
      {unlockFeedback && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between animate-fade-in shadow-lg">
          <div className="flex items-center gap-2.5">
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="font-medium">{unlockFeedback}</span>
          </div>
          <button
            onClick={() => setUnlockFeedback(null)}
            className="text-emerald-400 hover:text-white p-1 transition"
            aria-label="Close notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Video Surface or Paywall Card */}
      <div className="relative aspect-video rounded-2xl bg-black border border-surfaceBorder overflow-hidden shadow-2xl flex items-center justify-center">
        {isUnlocked ? (
          <>
            <video
              ref={videoRef}
              controls={!preRollActive && !preRollChecking}
              playsInline
              // @ts-ignore
              webkit-playsinline="true"
              x5-playsinline="true"
              controlsList="nodownload"
              className="w-full h-full object-cover"
            />

            {/* Brief Loading Overlay while checking Free VOD Pre-Roll Ad */}
            {preRollChecking && vod.priceTokens === 0 && (
              <div className="absolute inset-0 z-30 bg-black flex flex-col items-center justify-center gap-3">
                <div className="w-9 h-9 border-4 border-brandPurple border-t-transparent rounded-full animate-spin" />
                <span className="text-xs text-gray-300 font-semibold">Preparing free video replay...</span>
              </div>
            )}

            {/* Pre-Roll Advertisement Player Layer (All Free VODs) */}
            {preRollActive && preRollAd && (
              <div className="absolute inset-0 z-40 bg-black flex items-center justify-center animate-in fade-in duration-300">
                {preRollAd.mediaType === 'VIDEO' && preRollAd.videoUrl && !preRollVideoError ? (
                  <video
                    ref={preRollVideoRef}
                    autoPlay
                    playsInline
                    // @ts-ignore
                    webkit-playsinline="true"
                    muted={preRollMuted}
                    poster={preRollAd.imageUrl || undefined}
                    onEnded={advancePreRoll}
                    onError={() => setPreRollVideoError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={preRollAd.imageUrl || 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800'}
                    alt={preRollAd.title}
                    className="w-full h-full object-cover"
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/80 pointer-events-none" />

                {/* Top Bar */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-50">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="shrink-0 px-2.5 py-1 rounded-full bg-yellow-500/95 text-black text-[10px] font-black uppercase tracking-wider shadow">
                      {preRollAd.badge || 'AD'} • {preRollTimeLeft}s
                    </span>
                    {preRollQueue.length > 1 && (
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-black/75 border border-white/20 text-white text-[10px] font-bold">
                        Ad {preRollIndex + 1} of {preRollQueue.length}
                      </span>
                    )}
                    <span className="hidden sm:inline-block shrink-0 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-bold">
                      Free VOD Ad
                    </span>
                    <span className="text-xs font-bold text-white drop-shadow truncate max-w-[220px]">
                      {preRollAd.title}
                    </span>
                  </div>
                  <a
                    href={preRollAd.targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      fetch('/api/ads/public', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ id: preRollAd.id, event: 'click' }),
                      }).catch(() => {});
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white text-black text-xs font-black flex items-center gap-1.5 shadow-lg transition hover:scale-105"
                  >
                    <span>{preRollAd.ctaText || 'Learn More'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* Centered Tap-to-Play Overlay if Browser Blocked Autoplay */}
                {preRollAutoplayBlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreRollAutoplayBlocked(false);
                      preRollVideoRef.current?.play().catch(() => {});
                    }}
                    className="relative z-50 btn-glow-purple px-6 py-3 rounded-2xl text-xs sm:text-sm font-black text-white flex items-center gap-2 shadow-2xl hover:scale-105 transition"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Play Ad &amp; Continue to Free VOD</span>
                  </button>
                )}

                {/* Bottom Controls & Skip Button */}
                <div className="absolute bottom-4 left-4 right-4 z-50 flex items-center justify-between gap-2">
                  {preRollAd.mediaType === 'VIDEO' && !preRollVideoError ? (
                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !preRollMuted;
                        setPreRollMuted(nextMuted);
                        if (preRollVideoRef.current) {
                          preRollVideoRef.current.muted = nextMuted;
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black text-white text-xs font-bold border border-white/20 backdrop-blur-md flex items-center gap-1.5 transition"
                    >
                      {preRollMuted ? (
                        <>
                          <VolumeX className="w-3.5 h-3.5 text-pink-400" />
                          <span>Unmute</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Mute</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <div />
                  )}

                  {canSkip ? (
                    <button
                      type="button"
                      onClick={advancePreRoll}
                      className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-brandPurple to-brandPink text-white text-xs font-black flex items-center gap-1.5 shadow-lg hover:scale-105 transition animate-pulse"
                    >
                      <span>{preRollIndex + 1 < preRollQueue.length ? 'Next Ad' : 'Skip Ad'}</span>
                      <FastForward className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <div className="px-3 py-1.5 rounded-xl bg-black/75 text-gray-200 text-xs font-bold border border-white/15 backdrop-blur-md">
                      {preRollIndex + 1 < preRollQueue.length
                        ? `Next Ad in ${skipCountdown}s`
                        : `Skip Ad in ${skipCountdown}s`}
                    </div>
                  )}
                </div>

                {/* Progress Bar */}
                <div className="absolute bottom-0 inset-x-0 h-1 bg-white/15 z-50">
                  <div
                    className="h-full bg-gradient-to-r from-yellow-400 to-brandPink transition-all duration-1000 ease-linear"
                    style={{
                      width: `${Math.min(100, Math.max(0, ((preRollTotalDuration - preRollTimeLeft) / Math.max(1, preRollTotalDuration)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </>
        ) : (
          /* Paywall Card */
          <div className="relative w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-4">
            {/* Blurry Background Image */}
            {vod.thumbnailUrl && (
              <img
                src={vod.thumbnailUrl}
                alt=""
                className="absolute inset-0 w-full h-full object-cover blur-md opacity-30 pointer-events-none"
              />
            )}

            <div className="relative z-10 p-4 rounded-3xl bg-amber-500/20 text-tokenGold border border-amber-400/40 shadow-xl animate-pulse-subtle">
              <Lock className="w-10 h-10" />
            </div>

            <div className="relative z-10 space-y-1.5 max-w-md">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-tokenGold text-xs font-bold">
                <Coins className="w-3.5 h-3.5 text-tokenGold" />
                <span>Pay-Per-View Video</span>
              </div>
              <h2 className="text-xl font-black text-white">Unlock Exclusive Stream Recording</h2>
              <p className="text-xs text-gray-300 leading-relaxed">
                This exclusive stream recording requires an unlock of{' '}
                <span className="text-tokenGold font-bold">{vod.priceTokens} Tokens</span>.
                Tokens will be deducted directly from your wallet balance. Unlock once and watch unlimited replays anytime.
              </p>
            </div>

            {/* Wallet Balance Indicator */}
            {user && (
              <div className="relative z-10 flex items-center gap-2 text-xs px-3.5 py-1.5 rounded-full bg-black/70 border border-surfaceBorder backdrop-blur-md">
                <Coins className="w-3.5 h-3.5 text-tokenGold" />
                <span className="text-gray-400">Current Wallet Balance:</span>
                <span className={`font-black ${hasEnoughTokens ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {userBalance} Tokens
                </span>
                {!hasEnoughTokens && (
                  <span className="text-[11px] text-rose-300 font-semibold">
                    (Need {vod.priceTokens - userBalance} more)
                  </span>
                )}
              </div>
            )}

            {!user ? (
              <div className="relative z-10 flex flex-col items-center gap-3 pt-2">
                <Link
                  href={`/login?redirect=/vod/${vod.id}`}
                  className="btn-glow-purple px-7 py-3.5 rounded-xl text-xs font-black text-white flex items-center gap-2 shadow-xl hover:scale-105 transition"
                >
                  <Lock className="w-4 h-4 text-purple-200" />
                  <span>Log In to Unlock & Watch ({vod.priceTokens} Tokens)</span>
                </Link>
                <p className="text-[11px] text-gray-400">
                  New to platform?{' '}
                  <Link href="/register" className="text-brandPurple font-bold hover:underline">
                    Create Account (18+)
                  </Link>
                </p>
              </div>
            ) : (
              <div className="relative z-10 flex flex-col sm:flex-row items-center gap-3 pt-2">
                {hasEnoughTokens ? (
                  <button
                    onClick={handleUnlock}
                    disabled={unlocking}
                    className="btn-glow-gold px-7 py-3 rounded-xl text-xs font-black text-black flex items-center gap-2 shadow-xl hover:scale-105 transition"
                  >
                    <Coins className="w-4 h-4 text-black" />
                    <span>
                      {unlocking ? 'Deducting Tokens & Unlocking...' : `Unlock Now (${vod.priceTokens} Tokens)`}
                    </span>
                  </button>
                ) : (
                  <button
                    onClick={openPurchaseModal}
                    className="btn-glow-gold px-7 py-3 rounded-xl text-xs font-black text-black flex items-center gap-2 shadow-xl hover:scale-105 transition"
                  >
                    <Coins className="w-4 h-4 text-black" />
                    <span>Get Tokens ({userBalance} / {vod.priceTokens} Available)</span>
                  </button>
                )}

                {hasEnoughTokens && (
                  <span className="text-[11px] text-gray-400">
                    {vod.priceTokens} Tokens will be deducted
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Video Details & Creator Section */}
      <div className="p-6 rounded-2xl glass-panel border border-surfaceBorder space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-xl font-black text-white">{vod.title}</h1>
            <div className="flex items-center gap-3 text-xs text-gray-400">
              <span className="flex items-center gap-1">
                <Eye className="w-3.5 h-3.5" />
                <span>{vod.viewCount} views</span>
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Recorded {new Date(vod.createdAt).toLocaleDateString()}</span>
              </span>
              {vod.priceTokens > 0 ? (
                <>
                  <span>•</span>
                  <span className="text-tokenGold font-bold flex items-center gap-1">
                    <Coins className="w-3.5 h-3.5" />
                    <span>{vod.priceTokens} Tokens PPV</span>
                  </span>
                </>
              ) : (
                <>
                  <span>•</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold text-[10px]">
                    Free • Ad-Supported
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user?.role === 'ADMIN' && (
              <>
                <button
                  onClick={() => setIsEditOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-surfaceLight hover:bg-brandPurple text-white border border-surfaceBorder hover:border-brandPurple/60 text-xs font-bold flex items-center gap-1.5 transition shadow"
                  title="Edit VOD details, price, stream URL (CRUD)"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Edit VOD (CRUD)</span>
                </button>
                <button
                  onClick={async () => {
                    if (!confirm(`Are you sure you want to delete "${vod.title}"?`)) return;
                    try {
                      const res = await fetch(`/api/vod/${vod.id}`, { method: 'DELETE' });
                      if (res.ok) {
                        router.push('/vods');
                      } else {
                        const d = await res.json();
                        alert(d.error || 'Failed to delete VOD');
                      }
                    } catch (err: any) {
                      alert(err.message);
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-surfaceLight hover:bg-red-500/20 text-gray-300 hover:text-red-400 border border-surfaceBorder hover:border-red-500/30 text-xs font-bold flex items-center gap-1.5 transition"
                  title="Delete VOD recording"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </>
            )}

            {vod.streamer?.streams?.length > 0 && (
              <button
                onClick={() => {
                  if (!user) {
                    router.push(`/login?redirect=${encodeURIComponent(`/vod/${vodId}`)}`);
                    return;
                  }
                  setIsTipModalOpen(true);
                }}
                className="btn-glow-gold px-4 py-2.5 rounded-xl text-xs font-black text-black flex items-center gap-1.5"
              >
                <Coins className="w-4 h-4" />
                <span>Tip Broadcaster</span>
              </button>
            )}

            {vod.streamer?.streams?.length > 0 && (
              <Link
                href={`/watch/${vod.streamer.streams[0].id}`}
                className="px-4 py-2.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Video className="w-4 h-4" />
                <span>Watch Live Room</span>
              </Link>
            )}
          </div>
        </div>

        {vod.description && (
          <p className="text-xs text-gray-300 pt-3 border-t border-surfaceBorder leading-relaxed">
            {vod.description}
          </p>
        )}
      </div>

      {/* Tip Modal */}
      {vod.streamer?.streams?.length > 0 && (
        <SendTipModal
          streamId={vod.streamer.streams[0].id}
          streamerName={vod.streamer.displayName}
          isOpen={isTipModalOpen}
          onClose={() => setIsTipModalOpen(false)}
        />
      )}

      {/* Edit VOD CRUD Modal */}
      <VodCrudModal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        vodToEdit={vod}
        onSaved={(updatedVod) => {
          setVod((prev: any) => ({ ...prev, ...updatedVod }));
        }}
        onDeleted={() => {
          router.push('/vods');
        }}
      />
    </div>
  );
}
