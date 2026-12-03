import { execFile } from 'node:child_process';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Win32TaskbarProbe {
  taskbarDip: Rect;
  notifyLeftDip: number | null;
  isHorizontalBottom: boolean;
}

/**
 * Pure geometry helper: places the BatteryHub strip vertically centered on the Windows taskbar
 * and anchored immediately left of TrayNotifyWnd (or a safe default margin if TrayNotifyWnd is absent).
 */
export function computeStripBounds(opts: {
  taskbarDip: Rect;
  notifyLeftDip: number | null;
  stripWidth: number;
  offsetX: number;
}): Rect {
  const { taskbarDip, notifyLeftDip, stripWidth, offsetX } = opts;
  const width = Math.max(48, Math.min(520, Math.round(stripWidth)));
  const anchorLeft =
    notifyLeftDip !== null
      ? notifyLeftDip - offsetX
      : taskbarDip.x + taskbarDip.width - 250 - offsetX;
  const rawX = Math.round(anchorLeft - width - 6);
  const minX = taskbarDip.x + 48;
  const maxX = Math.max(
    minX,
    notifyLeftDip !== null ? notifyLeftDip - width - 2 : taskbarDip.x + taskbarDip.width - width - 16
  );
  const x = Math.max(minX, Math.min(maxX, rawX));

  return {
    x,
    y: taskbarDip.y,
    width,
    height: Math.max(32, taskbarDip.height),
  };
}

/**
 * Pure geometry helper: places the BatteryHub hover card centered above the hovered strip item
 * and clamped within the primary display bounds.
 */
export function computeHoverCardBounds(opts: {
  taskbarDip: Rect;
  anchorCenterX: number;
  cardWidth: number;
  cardHeight: number;
  displayBounds: Rect;
}): Rect {
  const { taskbarDip, anchorCenterX, cardWidth, cardHeight, displayBounds } = opts;
  const rawX = Math.round(anchorCenterX - cardWidth / 2);
  const minX = displayBounds.x + 8;
  const maxX = Math.max(minX, displayBounds.x + displayBounds.width - cardWidth - 8);
  const x = Math.max(minX, Math.min(maxX, rawX));
  const y = Math.max(displayBounds.y + 8, taskbarDip.y - cardHeight - 8);

  return {
    x,
    y,
    width: cardWidth,
    height: cardHeight,
  };
}

interface Win32Api {
  findWindowW: (cls: string, win: string | null) => number | bigint;
  findWindowExW: (parent: number | bigint, after: number | bigint, cls: string, win: string | null) => number | bigint;
  getWindow: (hwnd: number | bigint, cmd: number) => number | bigint;
  getWindowRect: (hwnd: number | bigint, rectOut: { left: number; top: number; right: number; bottom: number }) => boolean;
  getWindowLongPtr: (hwnd: number | bigint, idx: number) => number | bigint;
  setWindowLongPtr: (hwnd: number | bigint, idx: number, val: number | bigint) => number | bigint;
  setWindowPos: (
    hwnd: number | bigint,
    insertAfter: number | bigint,
    x: number,
    y: number,
    cx: number,
    cy: number,
    flags: number
  ) => boolean;
  shQueryUserNotificationState: (stateOut: [number]) => number;
}

let cachedApi: Win32Api | null | undefined;

function getWin32Api(): Win32Api | null {
  if (cachedApi !== undefined) return cachedApi;
  if (process.platform !== 'win32') {
    cachedApi = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi') as typeof import('koffi');
    const user32 = koffi.load('user32.dll');
    const shell32 = koffi.load('shell32.dll');

    const RECT = koffi.struct('RECT', {
      left: 'long',
      top: 'long',
      right: 'long',
      bottom: 'long',
    });

    const FindWindowW = user32.func('intptr __stdcall FindWindowW(const char16 *lpClassName, const char16 *lpWindowName)');
    const FindWindowExW = user32.func(
      'intptr __stdcall FindWindowExW(intptr hWndParent, intptr hWndChildAfter, const char16 *lpszClass, const char16 *lpszWindow)'
    );
    const GetWindow = user32.func('intptr __stdcall GetWindow(intptr hWnd, uint uCmd)');
    const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr hWnd, _Out_ RECT *lpRect)');
    const GetWindowLongPtrW = user32.func('intptr __stdcall GetWindowLongPtrW(intptr hWnd, int nIndex)');
    const SetWindowLongPtrW = user32.func('intptr __stdcall SetWindowLongPtrW(intptr hWnd, int nIndex, intptr dwNewLong)');
    const SetWindowPos = user32.func(
      'bool __stdcall SetWindowPos(intptr hWnd, intptr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags)'
    );
    const SHQueryUserNotificationState = shell32.func('long __stdcall SHQueryUserNotificationState(_Out_ int *pquns)');

    void RECT;
    cachedApi = {
      findWindowW: (cls, win) => FindWindowW(cls, win),
      findWindowExW: (parent, after, cls, win) => FindWindowExW(parent, after, cls, win),
      getWindow: (hwnd, cmd) => GetWindow(hwnd, cmd),
      getWindowRect: (hwnd, out) => GetWindowRect(hwnd, out),
      getWindowLongPtr: (hwnd, idx) => GetWindowLongPtrW(hwnd, idx),
      setWindowLongPtr: (hwnd, idx, val) => SetWindowLongPtrW(hwnd, idx, val),
      setWindowPos: (hwnd, after, x, y, cx, cy, flags) => SetWindowPos(hwnd, after, x, y, cx, cy, flags),
      shQueryUserNotificationState: (out) => SHQueryUserNotificationState(out),
    };
  } catch {
    cachedApi = null;
  }
  return cachedApi;
}

export function probeWin32Taskbar(scaleFactor: number): Win32TaskbarProbe | null {
  const api = getWin32Api();
  if (!api) return null;

  try {
    const trayHwnd = api.findWindowW('Shell_TrayWnd', null);
    if (!trayHwnd || Number(trayHwnd) === 0) return null;

    const trayRect = { left: 0, top: 0, right: 0, bottom: 0 };
    if (!api.getWindowRect(trayHwnd, trayRect)) return null;

    const sf = scaleFactor > 0 ? scaleFactor : 1;
    const taskbarDip: Rect = {
      x: Math.round(trayRect.left / sf),
      y: Math.round(trayRect.top / sf),
      width: Math.round((trayRect.right - trayRect.left) / sf),
      height: Math.round((trayRect.bottom - trayRect.top) / sf),
    };
    if (taskbarDip.width <= 0 || taskbarDip.height <= 0) return null;

    const isHorizontalBottom = taskbarDip.width > taskbarDip.height * 2;
    let notifyLeftDip: number | null = null;
    const notifyHwnd = api.findWindowExW(trayHwnd, 0, 'TrayNotifyWnd', null);
    if (notifyHwnd && Number(notifyHwnd) !== 0) {
      const nRect = { left: 0, top: 0, right: 0, bottom: 0 };
      if (api.getWindowRect(notifyHwnd, nRect) && nRect.left > trayRect.left) {
        notifyLeftDip = Math.round(nRect.left / sf);
      }
    }

    return { taskbarDip, notifyLeftDip, isHorizontalBottom };
  } catch {
    return null;
  }
}

/**
 * Returns true ONLY when a true fullscreen D3D/exclusive app is active (QUNS_RUNNING_D3D_FULL_SCREEN = 3).
 * QUNS_BUSY (2) fires on normal desktops/borderless windows and must NOT hide the taskbar strip.
 */
export function isFullscreenAppActive(): boolean {
  const api = getWin32Api();
  if (!api) return false;
  try {
    const out: [number] = [0];
    const hr = api.shQueryUserNotificationState(out);
    if (hr === 0) {
      return out[0] === 3;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function readHwndIntPtr(nativeHandle: Buffer): bigint {
  return nativeHandle.length >= 8
    ? nativeHandle.readBigUInt64LE(0)
    : BigInt(nativeHandle.readUInt32LE(0));
}

/**
 * Applies WS_EX_NOACTIVATE (0x08000000) | WS_EX_TOOLWINDOW (0x00000080) to an Electron BrowserWindow's native handle
 * so hovering or clicking never steals focus from active games/apps.
 */
export function applyNoActivateToolWindow(nativeHandle: Buffer): void {
  const api = getWin32Api();
  if (!api || !nativeHandle || nativeHandle.length < 4) return;
  try {
    const GWL_EXSTYLE = -20;
    const WS_EX_TOOLWINDOW = 0x00000080n;
    const WS_EX_NOACTIVATE = 0x08000000n;
    const ptrVal = readHwndIntPtr(nativeHandle);
    const current = BigInt(api.getWindowLongPtr(ptrVal, GWL_EXSTYLE));
    api.setWindowLongPtr(ptrVal, GWL_EXSTYLE, current | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE);
  } catch {
    /* ignore */
  }
}

/**
 * Raises the overlay window to HWND_TOPMOST without activating it, ensuring it stays above Shell_TrayWnd.
 */
export function raiseWindowTopmost(nativeHandle: Buffer): void {
  const api = getWin32Api();
  if (!api || !nativeHandle || nativeHandle.length < 4) return;
  try {
    const HWND_TOPMOST = -1;
    const SWP_NOSIZE = 0x0001;
    const SWP_NOMOVE = 0x0002;
    const SWP_NOACTIVATE = 0x0010;
    const SWP_SHOWWINDOW = 0x0040;
    const ptrVal = readHwndIntPtr(nativeHandle);
    api.setWindowPos(ptrVal, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
  } catch {
    /* ignore */
  }
}

/**
 * Checks whether the strip window is still WS_EX_TOPMOST and above Shell_TrayWnd in Z-order.
 * Only calls SetWindowPos when Z-order actually needs restoring, avoiding periodic DWM recomposition.
 */
export function ensureStripAboveTaskbar(nativeHandle: Buffer): boolean {
  const api = getWin32Api();
  if (!api || !nativeHandle || nativeHandle.length < 4) return false;
  try {
    const GWL_EXSTYLE = -20;
    const WS_EX_TOPMOST = 0x00000008n;
    const GW_HWNDPREV = 3;

    const stripHwnd = readHwndIntPtr(nativeHandle);
    const exStyle = BigInt(api.getWindowLongPtr(stripHwnd, GWL_EXSTYLE));
    if ((exStyle & WS_EX_TOPMOST) === 0n) {
      raiseWindowTopmost(nativeHandle);
      return true;
    }

    const trayHwndRaw = api.findWindowW('Shell_TrayWnd', null);
    const trayHwnd = trayHwndRaw ? BigInt(trayHwndRaw) : 0n;
    if (trayHwnd === 0n) return false;

    let cur: number | bigint = stripHwnd;
    for (let i = 0; i < 64; i++) {
      const prev = api.getWindow(cur, GW_HWNDPREV);
      const prevPtr = prev ? BigInt(prev) : 0n;
      if (prevPtr === 0n) break;
      if (prevPtr === trayHwnd) {
        raiseWindowTopmost(nativeHandle);
        return true;
      }
      cur = prevPtr;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function detectWindowsTaskbarLight(fallbackLight: boolean): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(fallbackLight);
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'SystemUsesLightTheme'],
      { windowsHide: true, timeout: 1200 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(fallbackLight);
          return;
        }
        const m = stdout.match(/SystemUsesLightTheme\s+REG_DWORD\s+0x([0-9a-fA-F]+)/);
        if (m) {
          resolve(parseInt(m[1], 16) === 1);
        } else {
          resolve(fallbackLight);
        }
      }
    );
  });
}
