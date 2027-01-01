import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useWakeLock } from "./useWakeLock";

describe("useWakeLock", () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(
    globalThis,
    "navigator",
  );

  afterEach(() => {
    if (originalNavigator) {
      Object.defineProperty(globalThis, "navigator", originalNavigator);
    }
    vi.restoreAllMocks();
  });

  it("reports supported even without the native Wake Lock API (video fallback)", () => {
    // Remove wakeLock from navigator to simulate an insecure origin.
    const navNoWakeLock = { ...navigator } as unknown as Navigator;
    // @ts-expect-error intentionally deleting for the test
    delete (navNoWakeLock as Record<string, unknown>).wakeLock;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: navNoWakeLock,
    });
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
  });

  it("falls back to playing a hidden video when the native API is absent", async () => {
    const navNoWakeLock = { ...navigator } as unknown as Navigator;
    // @ts-expect-error intentionally deleting for the test
    delete (navNoWakeLock as Record<string, unknown>).wakeLock;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: navNoWakeLock,
    });
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);
    const { result } = renderHook(() => useWakeLock());
    await act(async () => {
      result.current.enable();
      await Promise.resolve();
    });
    expect(playSpy).toHaveBeenCalled();
    // a hidden video element was attached to the DOM
    expect(document.querySelector("video")).not.toBeNull();
  });
});
