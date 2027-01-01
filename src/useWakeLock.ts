import { useEffect, useRef, useCallback, useState, useMemo } from "react";
import { NOSLEEP_MP4, NOSLEEP_WEBM } from "./nosleepAssets";

/**
 * Keeps the screen awake while active.
 *
 * Prefers the Screen Wake Lock API (navigator.wakeLock), but that API is only
 * exposed in a secure context (HTTPS or localhost). On a plain-HTTP LAN IP —
 * how this app is typically reached from phones on the home network — it is
 * absent. In that case we fall back to the classic "NoSleep" trick: silently
 * loop a tiny muted inline <video>, which keeps mobile screens from sleeping
 * without needing HTTPS. Either way the feature is available to the user.
 *
 * Re-acquires on visibility change because browsers drop the native lock when
 * the tab is backgrounded.
 */
export function useWakeLock() {
  const lockRef = useRef<WakeLockSentinel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const wantRef = useRef(false);
  const [active, setActive] = useState(false);

  const hasNative =
    typeof navigator !== "undefined" && "wakeLock" in navigator;
  // The video fallback works anywhere a browser can play inline video, so the
  // feature is effectively always supported.
  const supported = typeof document !== "undefined";

  // Lazily create the hidden fallback video element.
  const ensureVideo = useCallback((): HTMLVideoElement => {
    if (videoRef.current) return videoRef.current;
    const v = document.createElement("video");
    v.setAttribute("playsinline", "");
    v.setAttribute("muted", "");
    v.muted = true;
    v.loop = true;
    // keep it out of layout + invisible, but not display:none (some browsers
    // won't play a fully hidden video)
    v.style.position = "fixed";
    v.style.width = "1px";
    v.style.height = "1px";
    v.style.opacity = "0";
    v.style.pointerEvents = "none";
    v.style.left = "-10px";
    v.style.top = "-10px";
    const mp4 = document.createElement("source");
    mp4.src = NOSLEEP_MP4;
    mp4.type = "video/mp4";
    const webm = document.createElement("source");
    webm.src = NOSLEEP_WEBM;
    webm.type = "video/webm";
    // webm first (smaller) with mp4 fallback for Safari
    v.appendChild(webm);
    v.appendChild(mp4);
    document.body.appendChild(v);
    videoRef.current = v;
    return v;
  }, []);

  const acquire = useCallback(async () => {
    if (hasNative) {
      if (lockRef.current) return;
      try {
        lockRef.current = await (navigator as Navigator).wakeLock.request(
          "screen",
        );
        setActive(true);
        lockRef.current.addEventListener("release", () => {
          lockRef.current = null;
          setActive(false);
        });
        return;
      } catch {
        // fall through to the video fallback (e.g. permission/policy denial)
      }
    }
    // Video fallback
    try {
      const v = ensureVideo();
      await v.play();
      setActive(true);
    } catch {
      setActive(false);
    }
  }, [hasNative, ensureVideo]);

  const enable = useCallback(() => {
    wantRef.current = true;
    void acquire();
  }, [acquire]);

  const disable = useCallback(() => {
    wantRef.current = false;
    lockRef.current?.release()?.catch(() => {});
    lockRef.current = null;
    if (videoRef.current) videoRef.current.pause();
    setActive(false);
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (wantRef.current && document.visibilityState === "visible")
        void acquire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [acquire]);

  // release on true unmount only
  useEffect(
    () => () => {
      lockRef.current?.release()?.catch(() => {});
      lockRef.current = null;
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.remove();
        videoRef.current = null;
      }
    },
    [],
  );

  // stable identity so consumers' deps don't churn every render
  return useMemo(
    () => ({ supported, active, enable, disable }),
    [supported, active, enable, disable],
  );
}
