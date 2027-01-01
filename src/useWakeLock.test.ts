import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWakeLock } from "./useWakeLock";

describe("useWakeLock", () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator",
  );
  const originalVisibility = Object.getOwnPropertyDescriptor(
    Document.prototype,
    "visibilityState",
  );

  afterEach(() => {
    if (originalNavigator) {
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    }
    // restore visibilityState override, if any test set it on the instance
    delete (document as unknown as Record<string, unknown>).visibilityState;
    if (originalVisibility) {
      // no-op: prototype descriptor untouched
    }
    // clean up any stray fallback videos
    document.querySelectorAll("video").forEach((v) => v.remove());
    vi.restoreAllMocks();
  });

  function deleteWakeLock() {
    const navNoWakeLock = { ...navigator } as unknown as Navigator;
    // @ts-expect-error intentionally deleting for the test
    delete (navNoWakeLock as Record<string, unknown>).wakeLock;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: navNoWakeLock,
    });
  }

  it("reports supported even without the native Wake Lock API (video fallback)", () => {
    deleteWakeLock();
    const { result } = renderHook(() => useWakeLock());
    expect(result.current.supported).toBe(true);
  });

  it("uses the native Wake Lock API when present", async () => {
    const request = vi.fn().mockResolvedValue({
      release: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
    });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(request).toHaveBeenCalledWith("screen");
    expect(result.current.active).toBe(true);
  });

  it("falls back to playing a hidden video when the native API is absent", async () => {
    deleteWakeLock();
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(playSpy).toHaveBeenCalled();
    expect(document.querySelector("video")).not.toBeNull();
  });

  // M1: disable() releases the native sentinel + 'release' listener flips active
  it("disable() releases the native sentinel and sets active false", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const addEventListener = vi.fn();
    const request = vi.fn().mockResolvedValue({ release, addEventListener });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(result.current.active).toBe(true);

    await act(async () => {
      result.current.disable();
      await Promise.resolve();
    });
    expect(release).toHaveBeenCalled();
    expect(result.current.active).toBe(false);
  });

  it("invoking the sentinel 'release' listener flips active false", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const addEventListener = vi.fn();
    const request = vi.fn().mockResolvedValue({ release, addEventListener });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(result.current.active).toBe(true);

    // capture the 'release' handler registered on the sentinel
    const call = addEventListener.mock.calls.find((c) => c[0] === "release");
    expect(call).toBeTruthy();
    const releaseHandler = call![1] as () => void;
    await act(async () => {
      releaseHandler();
      await Promise.resolve();
    });
    expect(result.current.active).toBe(false);
  });

  // M2: native request rejection -> video fallback
  it("native request() rejection falls through to the video fallback", async () => {
    const request = vi.fn().mockRejectedValue(new Error("NotAllowed"));
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(playSpy).toHaveBeenCalled();
    expect(result.current.active).toBe(true);
    expect(document.querySelector("video")).not.toBeNull();
  });

  // M3: fallback play rejection -> active stays false
  it("video fallback play() rejection leaves active false", async () => {
    deleteWakeLock();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(
      new Error("no play"),
    );
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.active).toBe(false);
  });

  // M4: visibilitychange re-acquires when enabled; not after disable
  it("visibilitychange re-acquires the lock when enabled", async () => {
    const addEventListener = vi.fn();
    const request = vi.fn().mockResolvedValue({
      release: vi.fn().mockResolvedValue(undefined),
      addEventListener,
    });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    // Simulate the browser dropping the lock on backgrounding by invoking the
    // sentinel's 'release' handler, which clears lockRef so acquire() can run.
    const releaseCall = addEventListener.mock.calls.find(
      (c) => c[0] === "release",
    );
    await act(async () => {
      (releaseCall![1] as () => void)();
      await Promise.resolve();
    });
    // reset the native lock so acquire() actually re-requests
    request.mockClear();
    request.mockResolvedValue({
      release: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(request).toHaveBeenCalled();
  });

  it("does NOT re-acquire on visibilitychange after disable()", async () => {
    const request = vi.fn().mockResolvedValue({
      release: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
    });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    await act(async () => {
      result.current.disable();
      await Promise.resolve();
    });
    request.mockClear();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
    });
    expect(request).not.toHaveBeenCalled();
  });

  // M5: unmount cleanup
  it("unmount releases the native sentinel", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({
      release,
      addEventListener: vi.fn(),
    });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result, unmount } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    await act(async () => {
      unmount();
      await Promise.resolve();
    });
    expect(release).toHaveBeenCalled();
  });

  it("unmount removes the fallback video from the DOM", async () => {
    deleteWakeLock();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(document.querySelector("video")).not.toBeNull();
    await act(async () => {
      unmount();
      await Promise.resolve();
    });
    expect(document.querySelector("video")).toBeNull();
  });

  // NICE: idempotent enable
  it("enable() is idempotent for the native lock (request called once)", async () => {
    const request = vi.fn().mockResolvedValue({
      release: vi.fn().mockResolvedValue(undefined),
      addEventListener: vi.fn(),
    });
    Object.defineProperty(globalThis.navigator, "wakeLock", {
      configurable: true,
      value: { request },
    });
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  // NICE: fallback video attributes + sources
  it("fallback video has loop/muted/playsinline and two sources", async () => {
    deleteWakeLock();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    const v = document.querySelector("video")!;
    expect(v.loop).toBe(true);
    expect(v.muted).toBe(true);
    expect(v.hasAttribute("playsinline")).toBe(true);
    expect(v.querySelectorAll("source")).toHaveLength(2);
  });

  // NICE: disable pauses the fallback video
  it("disable() pauses the fallback video", async () => {
    deleteWakeLock();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi
      .spyOn(HTMLMediaElement.prototype, "pause")
      .mockImplementation(() => {});
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    await act(async () => {
      result.current.disable();
      await Promise.resolve();
    });
    expect(pauseSpy).toHaveBeenCalled();
    expect(result.current.active).toBe(false);
  });
});
