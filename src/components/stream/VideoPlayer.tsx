'use client';

import React, { useRef, useEffect, useState, useCallback } from 'react';
import { Room, RoomEvent, RemoteTrack } from 'livekit-client';
import { io, Socket } from 'socket.io-client';
import Hls from 'hls.js';
import { Volume2, VolumeX, Maximize, Maximize2, Radio, Users, Sparkles, Wifi, Play, Globe, Camera, CameraOff, Smartphone, Laptop, Monitor, ExternalLink, FastForward, X } from 'lucide-react';

interface VideoPlayerProps {
  streamId: string;
  streamTitle: string;
  streamerName: string;
  viewerCount: number;
  isPrivate?: boolean;
  sourceType?: string;
  externalStreamUrl?: string | null;
  c2cEnabled?: boolean;
}

export default function VideoPlayer({
  streamId,
  streamTitle,
  streamerName,
  viewerCount,
  isPrivate = false,
  sourceType = 'WEBRTC',
  externalStreamUrl = null,
  c2cEnabled = true,
}: VideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoElementRef = useRef<HTMLVideoElement>(null);
  const audioElementRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const userCamRef = useRef<HTMLVideoElement>(null);

  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [livekitRoom, setLivekitRoom] = useState<Room | null>(null);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [currentSourceType, setCurrentSourceType] = useState(sourceType);
  const [currentExternalUrl, setCurrentExternalUrl] = useState(externalStreamUrl);
  const [connectionType, setConnectionType] = useState<
    'LIVEKIT_WEBRTC' | 'CLOUDINARY_EMBED' | 'HLS_STREAM' | 'DIRECT_INGEST'
  >('DIRECT_INGEST');

  // C2C (Cam-to-Cam) Viewer state
  const [userCamActive, setUserCamActive] = useState(false);
  const [userMicActive, setUserMicActive] = useState(false);
  const [userStream, setUserStream] = useState<MediaStream | null>(null);

  // Responsive device metrics & viewport sizing
  const [windowDimensions, setWindowDimensions] = useState({ width: 1280, height: 720 });
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [aspectMode, setAspectMode] = useState<'AUTO' | '16:9' | '9:16' | '4:3'>('AUTO');
  const [videoFit, setVideoFit] = useState<'cover' | 'contain'>('contain');
  const [showControlsMobile, setShowControlsMobile] = useState(false);

  // Advertisement states (Admin-controlled Pre-Roll Ad Queue & Lower-Third Player Overlays)
  const [preRollChecking, setPreRollChecking] = useState(true);
  const [preRollQueue, setPreRollQueue] = useState<any[]>([]);
  const [preRollIndex, setPreRollIndex] = useState(0);
  const [preRollActive, setPreRollActive] = useState(false);
  const [preRollTimeLeft, setPreRollTimeLeft] = useState(15);
  const [skipCountdown, setSkipCountdown] = useState(5);
  const [canSkip, setCanSkip] = useState(false);
  const [preRollMuted, setPreRollMuted] = useState(true);
  const [preRollVideoError, setPreRollVideoError] = useState(false);
  const preRollVideoRef = useRef<HTMLVideoElement>(null);
  const preRollAdvanceRef = useRef<() => void>(() => {});
  const preRollImpressedRef = useRef<string | null>(null);
  const preRollAd = preRollQueue[preRollIndex] || null;
  const isAdBlocking = preRollChecking || preRollActive;
  const isAdBlockingRef = useRef(isAdBlocking);
  useEffect(() => {
    isAdBlockingRef.current = isAdBlocking;
  }, [isAdBlocking]);

  const advancePreRoll = useCallback(() => {
    setPreRollVideoError(false);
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

  const [overlayAd, setOverlayAd] = useState<any | null>(null);
  const [overlayDismissed, setOverlayDismissed] = useState(false);

  // Fetch Pre-roll and Player Overlay ads
  useEffect(() => {
    const loadPreRoll = () => {
      preRollImpressedRef.current = null;
      setPreRollChecking(true);
      fetch(`/api/ads/public?placement=PRE_ROLL&_t=${Date.now()}`, { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.ads) && data.ads.length > 0) {
            setPreRollQueue(data.ads);
            setPreRollIndex(0);
            setPreRollVideoError(false);
            setPreRollActive(true);
          } else {
            setPreRollQueue([]);
            setPreRollIndex(0);
            setPreRollActive(false);
          }
        })
        .catch(() => {
          setPreRollQueue([]);
          setPreRollIndex(0);
          setPreRollActive(false);
        })
        .finally(() => {
          setPreRollChecking(false);
        });
    };

    const loadOverlay = () => {
      fetch(`/api/ads/public?placement=PLAYER_OVERLAY&_t=${Date.now()}`, { cache: 'no-store' })
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.ads) && data.ads.length > 0) {
            const chosen = data.ads[0];
            setOverlayAd(chosen);
            setOverlayDismissed(false);
            fetch('/api/ads/public', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: chosen.id, event: 'impression' }),
            }).catch(() => { });
          } else {
            setOverlayAd(null);
          }
        })
        .catch(() => { });
    };

    loadPreRoll();
    loadOverlay();

    const handleAdsUpdated = (event: any) => {
      const updatedPlacement = event?.detail?.placement || event?.placement;
      if (!updatedPlacement || updatedPlacement === 'ALL' || updatedPlacement === 'PRE_ROLL') {
        loadPreRoll();
      }
      if (!updatedPlacement || updatedPlacement === 'ALL' || updatedPlacement === 'PLAYER_OVERLAY') {
        loadOverlay();
      }
    };

    window.addEventListener('ads_updated', handleAdsUpdated);
    return () => {
      window.removeEventListener('ads_updated', handleAdsUpdated);
    };
  }, [streamId]);

  // Configure timers & log impression for the active ad in the Pre-Roll queue
  useEffect(() => {
    if (!preRollActive || !preRollAd) return;
    const duration = Math.max(5, Number(preRollAd.durationSeconds) || 15);
    const skipOffset =
      preRollAd.skipOffsetSeconds !== undefined && preRollAd.skipOffsetSeconds !== null
        ? Math.max(0, Number(preRollAd.skipOffsetSeconds))
        : 5;
    setPreRollTimeLeft(duration);
    setSkipCountdown(skipOffset);
    setCanSkip(skipOffset === 0);
    setPreRollVideoError(false);

    const impKey = `${preRollIndex}:${preRollAd.id}`;
    if (preRollImpressedRef.current !== impKey) {
      preRollImpressedRef.current = impKey;
      fetch('/api/ads/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: preRollAd.id, event: 'impression' }),
      }).catch(() => { });
    }
  }, [preRollActive, preRollIndex, preRollAd]);

  // Initialize Pre-Roll Video (HLS .m3u8 + MP4/WebM)
  useEffect(() => {
    if (!preRollActive || !preRollAd || preRollAd.mediaType !== 'VIDEO' || !preRollAd.videoUrl || preRollVideoError) {
      return;
    }

    const video = preRollVideoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    const isHls = preRollAd.videoUrl.includes('.m3u8');

    const tryPlay = () => {
      video.play().catch(() => {});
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

  // Pre-roll countdown timer
  useEffect(() => {
    if (!preRollActive || !preRollAd) return;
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
  }, [preRollActive, preRollIndex, preRollAd]);

  useEffect(() => {
    const updateMetrics = () => {
      if (typeof window === 'undefined') return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      setWindowDimensions({ width: w, height: h });
      const mobile = w <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      setIsMobileDevice(mobile);
      setIsPortrait(h > w);
    };

    updateMetrics();
    window.addEventListener('resize', updateMetrics);
    window.addEventListener('orientationchange', updateMetrics);
    return () => {
      window.removeEventListener('resize', updateMetrics);
      window.removeEventListener('orientationchange', updateMetrics);
    };
  }, []);

  const getContainerAspectClass = () => {
    if (aspectMode === 'AUTO') {
      if (isMobileDevice && isPortrait) {
        return 'aspect-[9/16] w-full max-w-[400px] max-h-[72vh] mx-auto min-h-[350px] shadow-2xl';
      }
      return 'aspect-video w-full max-h-[55vh] sm:max-h-[58vh] lg:max-h-[64vh] min-h-[220px] sm:min-h-[320px]';
    }
    if (aspectMode === '9:16') {
      return 'aspect-[9/16] w-full max-w-[400px] max-h-[72vh] mx-auto min-h-[350px] shadow-2xl';
    }
    if (aspectMode === '4:3') {
      return 'aspect-[4/3] w-full max-w-[680px] max-h-[60vh] mx-auto min-h-[260px]';
    }
    return 'aspect-video w-full max-h-[55vh] sm:max-h-[58vh] lg:max-h-[64vh] min-h-[220px] sm:min-h-[320px]';
  };

  // Sync props when stream data updates
  useEffect(() => {
    if (sourceType) setCurrentSourceType(sourceType);
    if (externalStreamUrl !== undefined) setCurrentExternalUrl(externalStreamUrl);
  }, [sourceType, externalStreamUrl]);

  // Resolved video URL for real external/HLS stream playback (no stock fallback video)
  const resolvedVideoUrl = currentExternalUrl || externalStreamUrl || null;

  // Unified Stream Playback Engine (LiveKit WebRTC + HLS + MP4 Direct Ingest Fallback)
  useEffect(() => {
    let room: Room | null = null;
    let hlsInstance: Hls | null = null;
    let isCancelled = false;

    const video = videoElementRef.current;
    if (!video) return;

    const playDirectMedia = (url: string) => {
      const isHls = url.includes('.m3u8');
      if (isHls && Hls.isSupported()) {
        setConnectionType('HLS_STREAM');
        if (hlsInstance) hlsInstance.destroy();
        hlsInstance = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 90,
        });

        hlsInstance.loadSource(url);
        hlsInstance.attachMedia(video);
        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
          if (isAdBlockingRef.current) {
            video.muted = true;
            video.pause();
          } else {
            video.play().catch(() => { });
          }
          setHasRemoteVideo(true);
        });

        hlsInstance.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            console.warn('HLS stream notice:', data.details);
            // Universal Safari/WebKit fallback if HLS.js MSE fails
            if (video.canPlayType('application/vnd.apple.mpegurl')) {
              video.src = url;
              if (isAdBlockingRef.current) {
                video.muted = true;
                video.pause();
              } else {
                video.play().catch(() => { });
              }
            }
          }
        });
      } else if (isHls && video.canPlayType('application/vnd.apple.mpegurl')) {
        // Native HLS for Safari (iOS & macOS)
        setConnectionType('HLS_STREAM');
        video.src = url;
        const onLoaded = () => {
          if (isAdBlockingRef.current) {
            video.muted = true;
            video.pause();
          } else {
            video.play().catch(() => { });
          }
          setHasRemoteVideo(true);
        };
        video.addEventListener('loadedmetadata', onLoaded, { once: true });
        if (video.readyState >= 1) {
          onLoaded();
        }
      } else {
        setConnectionType(
          currentSourceType === 'EXTERNAL_EMBED' ? 'CLOUDINARY_EMBED' : 'DIRECT_INGEST'
        );
        if (video.src !== url) {
          video.src = url;
        }
        video.loop = true;
        if (isAdBlockingRef.current) {
          video.muted = true;
          video.pause();
        } else {
          video.play().catch(() => { });
        }
        setHasRemoteVideo(true);
      }
    };

    // Only play direct media when a real external/HLS stream URL is configured.
    // Otherwise wait for live broadcaster frames via WebRTC or LiveKit.
    if (resolvedVideoUrl) {
      playDirectMedia(resolvedVideoUrl);
    } else {
      setHasRemoteVideo(false);
    }

    // Concurrently attempt LiveKit cloud connection for WebRTC if configured
    if (currentSourceType === 'WEBRTC') {
      fetch('/api/stream/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ streamId }),
      })
        .then((res) => res.json())
        .then(async (data) => {
          if (isCancelled) return;
          const { serverUrl, participantToken } = data?.credentials || {};
          if (serverUrl && (serverUrl.startsWith('wss://') || serverUrl.startsWith('ws://'))) {
            setConnectionType('LIVEKIT_WEBRTC');
            room = new Room({ adaptiveStream: true, dynacast: true });
            room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
              if (track.kind === 'video' && videoElementRef.current) {
                track.attach(videoElementRef.current);
                if (isAdBlockingRef.current) {
                  videoElementRef.current.muted = true;
                  videoElementRef.current.pause();
                }
                setHasRemoteVideo(true);
              }
              if (track.kind === 'audio' && audioElementRef.current) {
                track.attach(audioElementRef.current);
                if (isAdBlockingRef.current) {
                  audioElementRef.current.muted = true;
                  audioElementRef.current.pause();
                }
              }
            });
            await room.connect(serverUrl, participantToken);
            if (!isCancelled) {
              setLivekitRoom(room);
            } else {
              room.disconnect();
            }
          }
        })
        .catch((err) => {
          console.warn('LiveKit subscriber notice:', err);
        });
    }

    // Single consolidated Socket.IO connection for source updates & WebRTC direct camera relay
    let directPc: RTCPeerConnection | null = null;
    const socket: Socket = io();
    let currentBroadcasterSocketId: string | null = null;
    let pendingViewerCandidates: RTCIceCandidateInit[] = [];
    let isTrackReceiving = false;

    const joinPlayerRoom = () => {
      socket.emit('join_room', {
        streamId,
        countViewer: false,
        user: { id: `viewer_player_${Math.random().toString(36).substring(2, 8)}`, username: 'Viewer', role: 'VIEWER' },
      });
      if (currentSourceType === 'WEBRTC' || currentSourceType === 'RTMP') {
        socket.emit('webrtc_viewer_join', { streamId });
      }
    };

    if (socket.connected) joinPlayerRoom();
    socket.on('connect', joinPlayerRoom);

    socket.on('stream_source_changed', (payload: any) => {
      if (payload.streamId === streamId) {
        setCurrentSourceType(payload.sourceType);
        setCurrentExternalUrl(payload.externalStreamUrl);
      }
    });

    const ICE_CONFIG: RTCConfiguration = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ],
    };

    if (currentSourceType === 'WEBRTC' || currentSourceType === 'RTMP') {
      // When broadcaster announces readiness, only request join if we do not already have active streaming video
      socket.on('webrtc_broadcaster_available', () => {
        if (
          directPc &&
          (directPc.connectionState === 'connected' || directPc.iceConnectionState === 'connected') &&
          isTrackReceiving
        ) {
          return;
        }
        socket.emit('webrtc_viewer_join', { streamId });
      });

      socket.on('webrtc_signal_offer', async ({ broadcasterSocketId, offer, streamId: targetStreamId }: any) => {
        if (targetStreamId !== streamId || isCancelled) return;

        // If we already have a stable, actively flowing stream from this broadcaster, don't restart it
        if (
          directPc &&
          (directPc.connectionState === 'connected' || directPc.iceConnectionState === 'connected') &&
          directPc.signalingState === 'stable' &&
          isTrackReceiving
        ) {
          return;
        }

        currentBroadcasterSocketId = broadcasterSocketId;

        if (directPc) {
          directPc.close();
        }
        pendingViewerCandidates = [];

        const pc = new RTCPeerConnection(ICE_CONFIG);
        directPc = pc;

        pc.ontrack = (event) => {
          if (event.streams && event.streams[0] && video) {
            isTrackReceiving = true;
            if (video.srcObject !== event.streams[0]) {
              if (video.src) {
                video.removeAttribute('src');
              }
              video.srcObject = event.streams[0];
              if (isAdBlockingRef.current) {
                video.muted = true;
                video.pause();
              } else {
                video.play().catch(() => { });
              }
              setHasRemoteVideo(true);
              setConnectionType('LIVEKIT_WEBRTC');
            }
          }
        };

        pc.onicecandidate = (event) => {
          if (event.candidate && currentBroadcasterSocketId) {
            socket.emit('webrtc_ice_candidate', {
              targetSocketId: currentBroadcasterSocketId,
              candidate: event.candidate,
              streamId,
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
            isTrackReceiving = false;
            // Attempt seamless reconnect
            socket.emit('webrtc_viewer_join', { streamId });
          }
        };

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(offer));

          // Flush any early arriving ICE candidates
          while (pendingViewerCandidates.length > 0) {
            const cand = pendingViewerCandidates.shift();
            if (cand) await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => { });
          }

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          socket.emit('webrtc_signal_answer', {
            targetSocketId: broadcasterSocketId,
            answer,
            streamId,
          });
        } catch (err) {
          console.warn('WebRTC viewer answer error:', err);
        }
      });

      socket.on('webrtc_ice_candidate', async ({ candidate }: any) => {
        if (directPc && directPc.signalingState !== 'closed' && candidate) {
          try {
            if (directPc.remoteDescription) {
              await directPc.addIceCandidate(new RTCIceCandidate(candidate));
            } else {
              pendingViewerCandidates.push(candidate);
            }
          } catch (err) {
            console.warn('WebRTC viewer addIceCandidate error:', err);
          }
        }
      });
    }

    return () => {
      isCancelled = true;
      if (room) {
        room.disconnect();
      }
      if (hlsInstance) {
        hlsInstance.destroy();
      }
      if (directPc) {
        directPc.close();
      }
      socket.disconnect();
    };
  }, [streamId, currentSourceType, resolvedVideoUrl]);

  // Pause & mute main live stream while ads are checking/playing; auto-resume when ads finish
  useEffect(() => {
    const video = videoElementRef.current;
    const audio = audioElementRef.current;

    if (isAdBlocking) {
      if (video) {
        video.muted = true;
        video.pause();
      }
      if (audio) {
        audio.muted = true;
        audio.pause();
      }
    } else {
      if (video) {
        video.muted = muted;
        video.volume = volume;
        if (video.src || video.srcObject) {
          video.play().catch(() => {});
        }
      }
      if (audio) {
        audio.muted = muted;
        audio.volume = volume;
        if (audio.src || audio.srcObject) {
          audio.play().catch(() => {});
        }
      }
    }
  }, [isAdBlocking, hasRemoteVideo, muted, volume]);

  // Volume & Mute listener
  useEffect(() => {
    if (audioElementRef.current) {
      audioElementRef.current.muted = isAdBlocking ? true : muted;
      audioElementRef.current.volume = volume;
    }
    if (videoElementRef.current) {
      videoElementRef.current.muted = isAdBlocking ? true : muted;
      videoElementRef.current.volume = volume;
    }
  }, [muted, volume, isAdBlocking]);

  // 2. Render high-fidelity cyber visualizer on canvas when remote video is not yet streaming
  useEffect(() => {
    if (hasRemoteVideo) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let tick = 0;

    const render = () => {
      tick += 0.03;
      const width = canvas.width;
      const height = canvas.height;

      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#090a12');
      bgGrad.addColorStop(0.5, '#120f24');
      bgGrad.addColorStop(1, '#08080c');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Grid lines
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.08)';
      ctx.lineWidth = 1;
      const step = 40;
      for (let x = 0; x < width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Dynamic spectrum bars
      const bars = 48;
      const barWidth = width / bars;
      for (let i = 0; i < bars; i++) {
        const freq = Math.sin(tick + i * 0.25) * Math.cos(tick * 0.7 + i * 0.1);
        const barHeight = Math.abs(freq) * (height * 0.35) + 20;
        const x = i * barWidth;
        const y = height / 2 - barHeight / 2;

        const barGrad = ctx.createLinearGradient(0, y, 0, y + barHeight);
        barGrad.addColorStop(0, '#ec4899');
        barGrad.addColorStop(0.5, '#8b5cf6');
        barGrad.addColorStop(1, '#f59e0b');

        ctx.fillStyle = barGrad;
        ctx.fillRect(x + 2, y, barWidth - 4, barHeight);
      }

      // Center Streamer Avatar Glow
      const cx = width / 2;
      const cy = height / 2;
      const pulseSize = 48 + Math.sin(tick * 2) * 4;

      const avatarGlow = ctx.createRadialGradient(cx, cy, 10, cx, cy, pulseSize + 25);
      avatarGlow.addColorStop(0, isPrivate ? 'rgba(236, 72, 153, 0.8)' : 'rgba(139, 92, 246, 0.8)');
      avatarGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = avatarGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, pulseSize + 25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1c1d27';
      ctx.beginPath();
      ctx.arc(cx, cy, pulseSize, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isPrivate ? '#ec4899' : '#8b5cf6';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(streamerName ? streamerName.substring(0, 2).toUpperCase() : 'LIVE', cx, cy);

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [streamerName, isPrivate, hasRemoteVideo]);

  // Cross-browser Fullscreen Change Listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = Boolean(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setFullscreen(isFs);
    };

    const video = videoElementRef.current as any;
    const handleVideoBeginFullscreen = () => setFullscreen(true);
    const handleVideoEndFullscreen = () => setFullscreen(false);

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    if (video) {
      video.addEventListener('webkitbeginfullscreen', handleVideoBeginFullscreen);
      video.addEventListener('webkitendfullscreen', handleVideoEndFullscreen);
    }

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);

      if (video) {
        video.removeEventListener('webkitbeginfullscreen', handleVideoBeginFullscreen);
        video.removeEventListener('webkitendfullscreen', handleVideoEndFullscreen);
      }
    };
  }, []);

  const toggleFullscreen = () => {
    const container: any = containerRef.current;
    const video: any = videoElementRef.current;
    if (!container) return;

    const isFs = Boolean(
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement ||
      (document as any).msFullscreenElement
    );

    if (!isFs) {
      if (container.requestFullscreen) {
        container.requestFullscreen().catch(() => {
          if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
        });
      } else if (container.webkitRequestFullscreen) {
        container.webkitRequestFullscreen();
      } else if (container.mozRequestFullScreen) {
        container.mozRequestFullScreen();
      } else if (container.msRequestFullscreen) {
        container.msRequestFullscreen();
      } else if (video?.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => { });
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen();
      } else if ((document as any).mozCancelFullScreen) {
        (document as any).mozCancelFullScreen();
      } else if ((document as any).msExitFullscreen) {
        (document as any).msExitFullscreen();
      }
    }
  };

  const handleUnmute = () => {
    setMuted(false);
    if (videoElementRef.current) {
      videoElementRef.current.muted = false;
      videoElementRef.current.play().catch(() => { });
    }
    if (audioElementRef.current) {
      audioElementRef.current.muted = false;
      audioElementRef.current.play().catch(() => { });
    }
  };

  // C2C Toggle camera
  const toggleUserCam = async () => {
    if (userCamActive) {
      if (userStream) {
        userStream.getTracks().forEach((t) => t.stop());
      }
      setUserStream(null);
      setUserCamActive(false);
      setUserMicActive(false);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 640, height: 480 },
          audio: true,
        });
        setUserStream(stream);
        setUserCamActive(true);
        setUserMicActive(true);
        if (userCamRef.current) {
          userCamRef.current.srcObject = stream;
        }
      } catch (err: any) {
        alert('Could not access your camera/microphone for C2C: ' + err.message);
      }
    }
  };

  // Sync userCamRef whenever stream attaches
  useEffect(() => {
    if (userCamRef.current && userStream) {
      userCamRef.current.srcObject = userStream;
      userCamRef.current.play().catch(() => { });
    }
  }, [userStream, userCamActive]);

  // Cleanup user camera stream on unmount or private exit
  useEffect(() => {
    return () => {
      if (userStream) {
        userStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [userStream]);

  return (
    <div className="space-y-2">
      {/* Video Viewport Container (Device Proportional) */}
      <div
        ref={containerRef}
        onClick={() => {
          if (muted) {
            handleUnmute();
          }
          setShowControlsMobile(!showControlsMobile);
        }}
        className={`relative rounded-2xl bg-black border border-surfaceBorder overflow-hidden shadow-2xl flex items-center justify-center group transition-all duration-300 ${getContainerAspectClass()}`}
      >
        {/* Video Surface */}
        <video
          ref={videoElementRef}
          autoPlay={!isAdBlocking}
          playsInline
          // @ts-ignore
          webkit-playsinline="true"
          x5-playsinline="true"
          controlsList="nodownload"
          crossOrigin="anonymous"
          muted={isAdBlocking ? true : muted}
          loop
          onPlaying={() => setHasRemoteVideo(true)}
          onLoadedData={() => setHasRemoteVideo(true)}
          onCanPlay={() => setHasRemoteVideo(true)}
          className={`absolute inset-0 w-full h-full ${videoFit === 'cover' ? 'object-cover' : 'object-contain'
            } z-10`}
        />
        <audio ref={audioElementRef} autoPlay />

        {/* Floating Tap to Unmute Banner */}
        {muted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleUnmute();
            }}
            className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-black/80 hover:bg-black text-white text-xs font-bold border border-white/20 backdrop-blur-md shadow-2xl flex items-center gap-1.5 transition hover:scale-105 pointer-events-auto"
          >
            <VolumeX className="w-3.5 h-3.5 text-pink-400" />
            <span>Tap to Unmute</span>
          </button>
        )}

        {/* Fallback Animated Visualizer */}
        {!hasRemoteVideo && (
          <canvas
            ref={canvasRef}
            width={960}
            height={540}
            className={`absolute inset-0 w-full h-full ${videoFit === 'cover' ? 'object-cover' : 'object-contain'
              } z-0`}
          />
        )}

        {/* Cam-to-Cam (C2C) Picture-in-Picture Viewer Cam */}
        {isPrivate && c2cEnabled && (
          <div className="absolute bottom-16 right-3 sm:right-4 z-30 w-36 sm:w-52 aspect-video rounded-xl bg-surface/90 backdrop-blur-md border-2 border-pink-500/80 shadow-2xl overflow-hidden flex flex-col items-center justify-center group/pip transition-all">
            {userCamActive ? (
              <video
                ref={userCamRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover mirror scale-x-[-1]"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-2 text-center">
                <CameraOff className="w-5 h-5 text-gray-400 mb-0.5" />
                <span className="text-[9px] text-gray-300 font-bold">Your Cam is Off</span>
              </div>
            )}

            {/* C2C PiP Control Bar */}
            <div className="absolute inset-x-0 bottom-0 p-1 bg-gradient-to-t from-black/90 to-transparent flex items-center justify-between">
              <span className="text-[8px] font-black uppercase tracking-wider text-pink-400 px-1">
                {userCamActive ? 'C2C LIVE' : 'STANDBY'}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleUserCam();
                  }}
                  className={`p-1 rounded-md text-[9px] font-bold transition flex items-center gap-1 ${userCamActive
                      ? 'bg-red-600/90 text-white hover:bg-red-700'
                      : 'bg-pink-600/90 text-white hover:bg-pink-700'
                    }`}
                  title={userCamActive ? 'Turn Off My Cam' : 'Broadcast My Cam'}
                >
                  {userCamActive ? <CameraOff className="w-2.5 h-2.5" /> : <Camera className="w-2.5 h-2.5" />}
                  <span className="text-[8px]">{userCamActive ? 'Stop' : 'Start'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top Overlay Badges - Horizontally scrollable on small screens */}
        <div className="absolute top-2.5 sm:top-4 left-2.5 sm:left-4 right-2.5 sm:right-4 flex items-center justify-between gap-2 pointer-events-none z-20">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 flex-nowrap touch-pan-x pointer-events-auto max-w-[70%] sm:max-w-none">
            <div className="shrink-0 flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-red-600/90 text-white text-[10px] sm:text-xs font-black tracking-wider uppercase shadow-lg shadow-red-600/40">
              <Radio className="w-3 h-3 animate-ping" />
              <span>{isPrivate ? 'PRIVATE SHOW (1:1)' : 'LIVE'}</span>
            </div>

            <div className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-[10px] sm:text-xs font-semibold border border-white/10">
              <Users className="w-3.5 h-3.5 text-brandPurple" />
              <span>{viewerCount} Viewers</span>
            </div>

            {/* Device & Aspect Ratio Badge */}
            <div className="shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[10px] text-gray-300">
              {aspectMode === 'AUTO' ? (
                isMobileDevice && isPortrait ? <Smartphone className="w-3 h-3 text-cyan-400" /> : <Laptop className="w-3 h-3 text-amber-400" />
              ) : aspectMode === '9:16' ? (
                <Smartphone className="w-3 h-3 text-cyan-400" />
              ) : (
                <Laptop className="w-3 h-3 text-amber-400" />
              )}
              <span className="font-semibold">
                {aspectMode === 'AUTO' ? (isMobileDevice && isPortrait ? 'Phone 9:16' : 'Laptop 16:9') : aspectMode}
              </span>
            </div>
          </div>

          <div className="shrink-0 text-[10px] sm:text-[11px] font-bold px-2 sm:px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-gray-300 border border-white/10 flex items-center gap-1.5">
            {currentSourceType === 'RTMP' ? (
              <>
                <Monitor className="w-3 h-3 text-amber-400 animate-pulse" />
                <span className="text-amber-300 hidden sm:inline">OBS Studio Live</span>
                <span className="text-amber-300 sm:hidden">OBS Live</span>
              </>
            ) : connectionType === 'CLOUDINARY_EMBED' || currentSourceType === 'EXTERNAL_EMBED' ? (
              <>
                <Globe className="w-3 h-3 text-cyan-400 animate-pulse" />
                <span className="text-cyan-300 hidden sm:inline">External Feed</span>
                <span className="text-cyan-300 sm:hidden">External</span>
              </>
            ) : connectionType === 'HLS_STREAM' ? (
              <>
                <Globe className="w-3 h-3 text-indigo-400 animate-pulse" />
                <span className="text-indigo-300 hidden sm:inline">HLS Adaptive</span>
                <span className="text-indigo-300 sm:hidden">HLS</span>
              </>
            ) : connectionType === 'LIVEKIT_WEBRTC' ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-400" />
                <span className="hidden sm:inline">Live Studio WebRTC</span>
                <span className="sm:hidden">Studio</span>
              </>
            ) : (
              <>
                <Wifi className="w-3 h-3 text-gray-400" />
                <span className="hidden sm:inline">Direct Feed</span>
                <span className="sm:hidden">Feed</span>
              </>
            )}
          </div>
        </div>

        {/* Bottom Controls Bar (Visible on Hover or Touch) */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute bottom-0 left-0 right-0 p-3 sm:p-4 bg-gradient-to-t from-black/95 via-black/60 to-transparent flex items-center justify-between gap-3 transition-opacity duration-200 z-20 ${showControlsMobile ? 'opacity-100 pointer-events-auto' : 'opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto'
            }`}
        >
          <div className="text-xs text-white font-bold truncate max-w-[140px] sm:max-w-xs shrink-0">
            {streamTitle}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar py-0.5 flex-nowrap touch-pan-x">
            {/* Volume control */}
            <div className="shrink-0 flex items-center gap-1.5 bg-surfaceLight/80 px-2 py-1.5 rounded-xl border border-white/10">
              <button
                onClick={() => setMuted(!muted)}
                className="text-white hover:text-gray-300 transition"
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-red-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-white" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setVolume(parseFloat(e.target.value));
                  setMuted(false);
                }}
                className="w-14 sm:w-16 h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer accent-brandPurple"
              />
            </div>

            {/* Quick Sizing & Aspect Switcher inside player */}
            <div className="shrink-0 flex items-center p-0.5 rounded-xl bg-surfaceLight/80 border border-white/10 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setAspectMode('AUTO')}
                className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${aspectMode === 'AUTO' ? 'bg-brandPurple text-white' : 'text-gray-400 hover:text-white'
                  }`}
                title="Auto Proportional to Device"
              >
                {isMobileDevice && isPortrait ? <Smartphone className="w-3 h-3 text-cyan-400" /> : <Laptop className="w-3 h-3 text-amber-400" />}
                <span className="hidden sm:inline">Auto</span>
              </button>
              <button
                type="button"
                onClick={() => setAspectMode('16:9')}
                className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${aspectMode === '16:9' ? 'bg-brandPurple text-white' : 'text-gray-400 hover:text-white'
                  }`}
                title="Laptop 16:9"
              >
                <Laptop className="w-3 h-3" />
                <span className="hidden sm:inline">16:9</span>
              </button>
              <button
                type="button"
                onClick={() => setAspectMode('9:16')}
                className={`px-2 py-1 rounded-lg flex items-center gap-1 transition ${aspectMode === '9:16' ? 'bg-brandPurple text-white' : 'text-gray-400 hover:text-white'
                  }`}
                title="Phone 9:16"
              >
                <Smartphone className="w-3 h-3" />
                <span className="hidden sm:inline">9:16</span>
              </button>
            </div>

            {/* Fit / Fill Toggle */}
            <button
              type="button"
              onClick={() => setVideoFit(videoFit === 'cover' ? 'contain' : 'cover')}
              className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition flex items-center gap-1 ${videoFit === 'cover'
                  ? 'bg-surfaceLight/80 border-white/10 text-gray-200 hover:text-white'
                  : 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300'
                }`}
              title="Toggle between Full Frame (Fit) and Edge-to-Edge (Fill)"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{videoFit === 'cover' ? 'Fill' : 'Fit'}</span>
            </button>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              className="shrink-0 p-2 rounded-xl bg-surfaceLight/80 hover:bg-surfaceLight text-white transition border border-white/10"
              title="Fullscreen"
            >
              <Maximize className="w-4 h-4 text-white" />
            </button>
          </div>
        </div>

        {/* Lower-Third Player Overlay Advertisement */}
        {overlayAd && !overlayDismissed && !preRollActive && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-14 sm:bottom-16 left-3 sm:left-4 right-3 sm:right-4 z-30 max-w-lg pointer-events-auto"
          >
            <div className="p-2.5 sm:p-3 rounded-2xl bg-black/85 backdrop-blur-md border border-white/15 shadow-2xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center gap-2.5 min-w-0">
                {overlayAd.imageUrl && (
                  <img
                    src={overlayAd.imageUrl}
                    alt={overlayAd.title}
                    className="w-10 h-10 rounded-xl object-cover bg-black border border-white/10 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1.5 py-0.2 rounded bg-pink-500/20 text-pink-300 text-[9px] font-black uppercase">
                      {overlayAd.badge || 'SPONSORED'}
                    </span>
                    <h4 className="text-xs font-bold text-white truncate">{overlayAd.title}</h4>
                  </div>
                  {overlayAd.description && (
                    <p className="text-[11px] text-gray-300 line-clamp-1 mt-0.5">{overlayAd.description}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={overlayAd.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    fetch('/api/ads/public', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ id: overlayAd.id, event: 'click' }),
                    }).catch(() => { });
                  }}
                  className="px-3 py-1 rounded-xl bg-gradient-to-r from-brandPurple to-brandPink text-white text-[11px] font-bold flex items-center gap-1 hover:opacity-95 shadow"
                >
                  <span>{overlayAd.ctaText || 'Learn More'}</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
                <button
                  onClick={() => setOverlayDismissed(true)}
                  className="p-1 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 transition"
                  title="Dismiss ad"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pre-Roll Video Advertisement Player Layer */}
        {preRollActive && preRollAd && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-0 z-40 bg-black flex items-center justify-center animate-in fade-in duration-300"
          >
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

            {/* Pre-roll Top Bar */}
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-50 pointer-events-auto">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-yellow-500/90 text-black text-[10px] font-black uppercase tracking-wider shadow">
                  {preRollAd.badge || 'AD'} • {preRollTimeLeft}s
                </span>
                {preRollQueue.length > 1 && (
                  <span className="px-2 py-0.5 rounded-full bg-black/75 border border-white/20 text-white text-[10px] font-bold">
                    Ad {preRollIndex + 1} of {preRollQueue.length}
                  </span>
                )}
                <span className="text-xs font-bold text-white drop-shadow truncate max-w-[200px]">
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
                  }).catch(() => { });
                }}
                className="px-3 py-1.5 rounded-xl bg-white/90 hover:bg-white text-black text-xs font-black flex items-center gap-1.5 shadow-lg transition hover:scale-105"
              >
                <span>{preRollAd.ctaText || 'Learn More'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {/* Pre-roll Bottom Controls & Skip Button */}
            <div className="absolute bottom-4 right-4 z-50 flex items-center gap-2 pointer-events-auto">
              {preRollAd.mediaType === 'VIDEO' && !preRollVideoError && (
                <button
                  type="button"
                  onClick={() => {
                    const nextMuted = !preRollMuted;
                    setPreRollMuted(nextMuted);
                    if (preRollVideoRef.current) {
                      preRollVideoRef.current.muted = nextMuted;
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-black/70 hover:bg-black text-white text-xs font-bold border border-white/20 backdrop-blur-md flex items-center gap-1.5 transition"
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
                <div className="px-3 py-1.5 rounded-xl bg-black/70 text-gray-300 text-xs font-bold border border-white/10 backdrop-blur-md">
                  {preRollIndex + 1 < preRollQueue.length
                    ? `Next Ad in ${skipCountdown}s`
                    : `Skip Ad in ${skipCountdown}s`}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Viewer Sizing & Screen Mode Ribbon (Always accessible & left-right scrollable on phones/laptops) */}
      <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl glass-panel border border-surfaceBorder text-xs">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5 flex-nowrap touch-pan-x">
          <span className="text-gray-400 font-bold shrink-0">Screen Size:</span>

          <button
            type="button"
            onClick={() => setAspectMode('AUTO')}
            className={`shrink-0 px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition font-semibold ${aspectMode === 'AUTO'
                ? 'bg-brandPurple text-white shadow'
                : 'bg-surfaceLight text-gray-300 hover:text-white border border-surfaceBorder'
              }`}
          >
            {isMobileDevice && isPortrait ? <Smartphone className="w-3.5 h-3.5 text-cyan-400" /> : <Laptop className="w-3.5 h-3.5 text-amber-400" />}
            <span>Auto ({isMobileDevice && isPortrait ? 'Phone' : 'Laptop'})</span>
          </button>

          <button
            type="button"
            onClick={() => setAspectMode('16:9')}
            className={`shrink-0 px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition font-semibold ${aspectMode === '16:9'
                ? 'bg-brandPurple text-white shadow'
                : 'bg-surfaceLight text-gray-300 hover:text-white border border-surfaceBorder'
              }`}
          >
            <Laptop className="w-3.5 h-3.5" />
            <span>16:9 (Laptop)</span>
          </button>

          <button
            type="button"
            onClick={() => setAspectMode('9:16')}
            className={`shrink-0 px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition font-semibold ${aspectMode === '9:16'
                ? 'bg-brandPurple text-white shadow'
                : 'bg-surfaceLight text-gray-300 hover:text-white border border-surfaceBorder'
              }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>9:16 (Phone)</span>
          </button>

          <button
            type="button"
            onClick={() => setVideoFit(videoFit === 'cover' ? 'contain' : 'cover')}
            className={`shrink-0 px-2.5 py-1 rounded-lg flex items-center gap-1.5 transition font-semibold border ${videoFit === 'cover'
                ? 'bg-surfaceLight text-gray-200 border-surfaceBorder hover:text-white'
                : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
              }`}
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>{videoFit === 'cover' ? 'Mode: Fill' : 'Mode: Fit'}</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-1.5 text-gray-400 shrink-0 font-medium text-[11px]">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>Device Sync Active</span>
        </div>
      </div>
    </div>
  );
}
