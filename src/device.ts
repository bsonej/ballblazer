export type DeviceKind = "mobile" | "computer";

export function deviceKind(): DeviceKind {
  return isMobileDevice() ? "mobile" : "computer";
}

export function isMobileDevice(): boolean {
  const ua = navigator.userAgent || "";
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData?.mobile) {
    return true;
  }
  if (/Android|iPhone|iPod|iPad|Mobile|Tablet/i.test(ua)) {
    return true;
  }
  // iPadOS reports a desktop Mac UA but exposes multi-touch.
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) {
    return true;
  }
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (finePointer) {
    return false;
  }
  const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
  const noHover = window.matchMedia("(hover: none)").matches;
  return coarsePointer && noHover && navigator.maxTouchPoints > 0;
}

export function applyDeviceClass(): void {
  document.documentElement.dataset.device = deviceKind();
}
