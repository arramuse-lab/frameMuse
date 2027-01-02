import { desktopCapturer, dialog, screen, shell, BrowserWindow } from 'electron';
import { ChildProcess, execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { promisify } from 'node:util';
import type {
  DesktopAppInputEvent,
  DesktopCursorState,
  DesktopPopupNotice,
  DesktopUiElementInfo,
  DesktopWindowAction,
  DesktopWindowInfo,
  WindowBounds,
} from './types';

const execFileAsync = promisify(execFile);

interface Win32CommandRequest {
  id: number;
  cmd: string;
  [key: string]: unknown;
}

interface Win32CommandResponse {
  id: number;
  ok: boolean;
  data?: unknown;
  error?: string;
}

interface RawOsWindow {
  hwnd: string;
  pid: number;
  title: string;
  processName: string;
  executablePath?: string;
  bounds: WindowBounds;
  isMinimized: boolean;
  isMaximized: boolean;
}

// Embedded PowerShell + C# Win32 host compiled in-memory once per app launch.
// Avoids native C++ addon builds while delivering <5ms window & input control on Windows.
const WIN32_BRIDGE_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class FrameMuseWin32 {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
    [DllImport("user32.dll")] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
    [DllImport("winmm.dll")] public static extern uint timeBeginPeriod(uint uPeriod);
    [DllImport("winmm.dll")] public static extern uint timeEndPeriod(uint uPeriod);

    public static void EnableDpiAwareness() {
        try {
            if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) {
                SetProcessDPIAware();
            }
        } catch {
            try { SetProcessDPIAware(); } catch {}
        }
    }

    public const int GWL_STYLE = -16;
    public const int GWL_EXSTYLE = -20;
    public const int WS_EX_TOOLWINDOW = 0x00000080;
    public const int WS_EX_TOPMOST = 0x00000008;
    public const uint GW_OWNER = 4;
    public const uint GW_ENABLEDPOPUP = 6;
    public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    public const int DWMWA_CLOAKED = 14;

    public const int SW_RESTORE = 9;
    public const int SW_MINIMIZE = 6;
    public const int SW_MAXIMIZE = 3;
    public const int SW_SHOWNOACTIVATE = 4;

    public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
    public static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
    public const uint SWP_NOACTIVATE = 0x0010;
    public const uint SWP_SHOWWINDOW = 0x0040;
    public const uint SWP_NOSIZE = 0x0001;
    public const uint SWP_NOMOVE = 0x0002;

    public const uint WM_CLOSE = 0x0010;
    public const uint WM_LBUTTONDOWN = 0x0201;
    public const uint WM_LBUTTONUP = 0x0202;
    public const uint WM_RBUTTONDOWN = 0x0204;
    public const uint WM_RBUTTONUP = 0x0205;
    public const uint WM_MOUSEMOVE = 0x0200;

    public const uint INPUT_MOUSE = 0;
    public const uint INPUT_KEYBOARD = 1;
    public const uint MOUSEEVENTF_MOVE = 0x0001;
    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;
    public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const uint KEYEVENTF_UNICODE = 0x0004;

    public class WinInfo {
        public string hwnd;
        public int pid;
        public string title;
        public string processName;
        public string executablePath;
        public int x;
        public int y;
        public int width;
        public int height;
        public bool isMinimized;
        public bool isMaximized;
    }

    public static RECT GetAccurateRect(IntPtr hWnd) {
        RECT r;
        if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) == 0) {
            if (r.Right > r.Left && r.Bottom > r.Top) return r;
        }
        GetWindowRect(hWnd, out r);
        return r;
    }

    public static List<WinInfo> ListWindows(int excludePid) {
        var result = new List<WinInfo>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
            if ((exStyle & WS_EX_TOOLWINDOW) != 0) return true;
            int cloaked = 0;
            if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int)) == 0 && cloaked != 0) {
                return true;
            }
            int len = GetWindowTextLength(hWnd);
            if (len <= 0) return true;
            var sb = new StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString().Trim();
            if (string.IsNullOrEmpty(title)) return true;

            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            if (pid == 0 || (excludePid > 0 && pid == (uint)excludePid)) return true;

            RECT r = GetAccurateRect(hWnd);
            int w = r.Right - r.Left;
            int h = r.Bottom - r.Top;
            if (w < 80 || h < 60) return true;

            string procName = "";
            string exePath = "";
            try {
                using (var proc = Process.GetProcessById((int)pid)) {
                    procName = proc.ProcessName ?? "";
                    try { exePath = proc.MainModule != null ? proc.MainModule.FileName : ""; } catch {}
                }
            } catch {}

            result.Add(new WinInfo {
                hwnd = hWnd.ToInt64().ToString(),
                pid = (int)pid,
                title = title,
                processName = procName,
                executablePath = exePath,
                x = r.Left,
                y = r.Top,
                width = w,
                height = h,
                isMinimized = IsIconic(hWnd),
                isMaximized = IsZoomed(hWnd)
            });
            return true;
        }, IntPtr.Zero);
        return result;
    }

    public static bool FocusWindow(IntPtr hWnd) {
        if (!IsWindow(hWnd)) return false;
        if (IsIconic(hWnd)) ShowWindow(hWnd, SW_RESTORE);
        IntPtr fg = GetForegroundWindow();
        uint curThread = GetCurrentThreadId();
        uint fgPid;
        uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
        if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, true);
        BringWindowToTop(hWnd);
        SetForegroundWindow(hWnd);
        if (fgThread != 0 && fgThread != curThread) AttachThreadInput(curThread, fgThread, false);
        return true;
    }

    public static void SendMouseClick(IntPtr hWnd, string action, double normX, double normY, string button, int deltaY, bool backgroundMode, IntPtr restoreHostHwnd) {
        if (!IsWindow(hWnd)) return;
        bool wasMinimized = IsIconic(hWnd);

        if (backgroundMode) {
            if (wasMinimized) {
                ShowWindow(hWnd, SW_SHOWNOACTIVATE);
                System.Threading.Thread.Sleep(70);
            }
            RECT rBg = GetAccurateRect(hWnd);
            int wBg = rBg.Right - rBg.Left;
            int hBg = rBg.Bottom - rBg.Top;
            if (wBg < 10 || hBg < 10) return;
            int sxBg = rBg.Left + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, normX)) * wBg);
            int syBg = rBg.Top + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, normY)) * hBg);

            POINT pt = new POINT { X = sxBg, Y = syBg };
            ScreenToClient(hWnd, ref pt);
            IntPtr lParam = new IntPtr(((pt.Y & 0xFFFF) << 16) | (pt.X & 0xFFFF));
            if (action == "move") {
                PostMessage(hWnd, WM_MOUSEMOVE, IntPtr.Zero, lParam);
            } else if (button == "right" || action == "rightclick") {
                PostMessage(hWnd, WM_RBUTTONDOWN, new IntPtr(2), lParam);
                PostMessage(hWnd, WM_RBUTTONUP, IntPtr.Zero, lParam);
            } else if (action == "dblclick") {
                PostMessage(hWnd, WM_LBUTTONDOWN, new IntPtr(1), lParam);
                PostMessage(hWnd, WM_LBUTTONUP, IntPtr.Zero, lParam);
                System.Threading.Thread.Sleep(30);
                PostMessage(hWnd, WM_LBUTTONDOWN, new IntPtr(1), lParam);
                PostMessage(hWnd, WM_LBUTTONUP, IntPtr.Zero, lParam);
            } else if (action == "down") {
                PostMessage(hWnd, WM_LBUTTONDOWN, new IntPtr(1), lParam);
            } else if (action == "up") {
                PostMessage(hWnd, WM_LBUTTONUP, IntPtr.Zero, lParam);
            } else {
                PostMessage(hWnd, WM_LBUTTONDOWN, new IntPtr(1), lParam);
                PostMessage(hWnd, WM_LBUTTONUP, IntPtr.Zero, lParam);
            }
            return;
        }

        POINT prevCursor;
        GetCursorPos(out prevCursor);
        FocusWindow(hWnd);
        System.Threading.Thread.Sleep(wasMinimized ? 90 : 20);

        RECT r = GetAccurateRect(hWnd);
        int w = r.Right - r.Left;
        int h = r.Bottom - r.Top;
        if (w < 10 || h < 10) return;
        int sx = r.Left + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, normX)) * w);
        int sy = r.Top + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, normY)) * h);

        MoveCursorVisible(sx, sy, action == "move" ? 10 : 14);
        System.Threading.Thread.Sleep(25);

        var inputs = new List<INPUT>();
        Action<uint, uint> pushMouse = (flags, data) => {
            var inp = new INPUT { type = INPUT_MOUSE };
            inp.U.mi = new MOUSEINPUT { dwFlags = flags, mouseData = data };
            inputs.Add(inp);
        };

        uint downFlag = button == "right" ? MOUSEEVENTF_RIGHTDOWN : (button == "middle" ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_LEFTDOWN);
        uint upFlag = button == "right" ? MOUSEEVENTF_RIGHTUP : (button == "middle" ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_LEFTUP);

        if (action == "wheel") {
            int wheelAmt = deltaY > 0 ? -120 : 120;
            pushMouse(MOUSEEVENTF_WHEEL, (uint)wheelAmt);
        } else if (action == "down") {
            pushMouse(downFlag, 0);
        } else if (action == "up") {
            pushMouse(upFlag, 0);
        } else if (action == "rightclick") {
            pushMouse(MOUSEEVENTF_RIGHTDOWN, 0);
            pushMouse(MOUSEEVENTF_RIGHTUP, 0);
        } else if (action == "dblclick") {
            var click1 = new INPUT[] {
                new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTDOWN } } },
                new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTUP } } }
            };
            SendInput((uint)click1.Length, click1, Marshal.SizeOf(typeof(INPUT)));
            System.Threading.Thread.Sleep(35);
            SendInput((uint)click1.Length, click1, Marshal.SizeOf(typeof(INPUT)));
        } else if (action == "click") {
            pushMouse(downFlag, 0);
            pushMouse(upFlag, 0);
        }

        if (inputs.Count > 0) {
            SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        }
        if (restoreHostHwnd != IntPtr.Zero && IsWindow(restoreHostHwnd) && action != "down") {
            SetCursorPos(prevCursor.X, prevCursor.Y);
            System.Threading.Thread.Sleep(40);
            FocusWindow(restoreHostHwnd);
        }
    }

    public static void SendMouseDrag(IntPtr hWnd, double fromNormX, double fromNormY, double toNormX, double toNormY, string button, int steps, bool backgroundMode, IntPtr restoreHostHwnd) {
        if (!IsWindow(hWnd)) return;
        bool wasMinimized = IsIconic(hWnd);
        int clampedSteps = Math.Max(3, Math.Min(30, steps <= 0 ? 10 : steps));

        if (backgroundMode) {
            if (wasMinimized) {
                ShowWindow(hWnd, SW_SHOWNOACTIVATE);
                System.Threading.Thread.Sleep(70);
            }
            RECT rBg = GetAccurateRect(hWnd);
            int wBg = rBg.Right - rBg.Left;
            int hBg = rBg.Bottom - rBg.Top;
            if (wBg < 10 || hBg < 10) return;

            POINT p1 = new POINT {
                X = rBg.Left + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, fromNormX)) * wBg),
                Y = rBg.Top + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, fromNormY)) * hBg)
            };
            POINT p2 = new POINT {
                X = rBg.Left + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, toNormX)) * wBg),
                Y = rBg.Top + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, toNormY)) * hBg)
            };
            ScreenToClient(hWnd, ref p1);
            ScreenToClient(hWnd, ref p2);

            IntPtr lStart = new IntPtr(((p1.Y & 0xFFFF) << 16) | (p1.X & 0xFFFF));
            PostMessage(hWnd, WM_LBUTTONDOWN, new IntPtr(1), lStart);
            for (int i = 1; i <= clampedSteps; i++) {
                double t = (double)i / clampedSteps;
                int cx = p1.X + (int)Math.Round((p2.X - p1.X) * t);
                int cy = p1.Y + (int)Math.Round((p2.Y - p1.Y) * t);
                IntPtr lMove = new IntPtr(((cy & 0xFFFF) << 16) | (cx & 0xFFFF));
                PostMessage(hWnd, WM_MOUSEMOVE, new IntPtr(1), lMove);
                System.Threading.Thread.Sleep(8);
            }
            IntPtr lEnd = new IntPtr(((p2.Y & 0xFFFF) << 16) | (p2.X & 0xFFFF));
            PostMessage(hWnd, WM_LBUTTONUP, IntPtr.Zero, lEnd);
            return;
        }

        POINT prevCursor;
        GetCursorPos(out prevCursor);
        FocusWindow(hWnd);
        System.Threading.Thread.Sleep(wasMinimized ? 90 : 20);

        RECT r = GetAccurateRect(hWnd);
        int w = r.Right - r.Left;
        int h = r.Bottom - r.Top;
        if (w < 10 || h < 10) return;

        int sx1 = r.Left + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, fromNormX)) * w);
        int sy1 = r.Top + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, fromNormY)) * h);
        int sx2 = r.Left + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, toNormX)) * w);
        int sy2 = r.Top + (int)Math.Round(Math.Max(0.0, Math.Min(1.0, toNormY)) * h);

        uint downFlag = button == "right" ? MOUSEEVENTF_RIGHTDOWN : (button == "middle" ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_LEFTDOWN);
        uint upFlag = button == "right" ? MOUSEEVENTF_RIGHTUP : (button == "middle" ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_LEFTUP);

        MoveCursorVisible(sx1, sy1, 12);
        System.Threading.Thread.Sleep(20);
        var downArr = new INPUT[] {
            new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = downFlag } } }
        };
        SendInput(1, downArr, Marshal.SizeOf(typeof(INPUT)));

        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        for (int i = 1; i <= clampedSteps; i++) {
            double t = (double)i / clampedSteps;
            int cx = sx1 + (int)Math.Round((sx2 - sx1) * t);
            int cy = sy1 + (int)Math.Round((sy2 - sy1) * t);
            MoveCursorPointImmediate(cx, cy, sw, sh);
            System.Threading.Thread.Sleep(12);
        }

        var upArr = new INPUT[] {
            new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = upFlag } } }
        };
        SendInput(1, upArr, Marshal.SizeOf(typeof(INPUT)));

        if (restoreHostHwnd != IntPtr.Zero && IsWindow(restoreHostHwnd)) {
            SetCursorPos(prevCursor.X, prevCursor.Y);
            System.Threading.Thread.Sleep(40);
            FocusWindow(restoreHostHwnd);
        }
    }

    public static void SendVkCombo(IntPtr hWnd, ushort vk, bool ctrl, bool alt, bool shift, bool meta, IntPtr restoreHostHwnd) {
        if (!IsWindow(hWnd)) return;
        bool wasMinimized = IsIconic(hWnd);
        FocusWindow(hWnd);
        System.Threading.Thread.Sleep(wasMinimized ? 90 : 20);
        var inputs = new List<INPUT>();
        Action<ushort, uint> addKey = (k, flags) => {
            var inp = new INPUT { type = INPUT_KEYBOARD };
            inp.U.ki = new KEYBDINPUT { wVk = k, dwFlags = flags };
            inputs.Add(inp);
        };
        if (ctrl) addKey(0x11, 0);
        if (alt) addKey(0x12, 0);
        if (shift) addKey(0x10, 0);
        if (meta) addKey(0x5B, 0);
        addKey(vk, 0);
        addKey(vk, KEYEVENTF_KEYUP);
        if (meta) addKey(0x5B, KEYEVENTF_KEYUP);
        if (shift) addKey(0x10, KEYEVENTF_KEYUP);
        if (alt) addKey(0x12, KEYEVENTF_KEYUP);
        if (ctrl) addKey(0x11, KEYEVENTF_KEYUP);
        SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        if (restoreHostHwnd != IntPtr.Zero && IsWindow(restoreHostHwnd)) {
            System.Threading.Thread.Sleep(35);
            FocusWindow(restoreHostHwnd);
        }
    }

    public static void SendUnicodeText(IntPtr hWnd, string text, IntPtr restoreHostHwnd) {
        if (!IsWindow(hWnd) || string.IsNullOrEmpty(text)) return;
        bool wasMinimized = IsIconic(hWnd);
        FocusWindow(hWnd);
        System.Threading.Thread.Sleep(wasMinimized ? 90 : 20);
        var inputs = new List<INPUT>();
        foreach (char ch in text) {
            if (ch == '\r') continue;
            if (ch == '\n') {
                var retDown = new INPUT { type = INPUT_KEYBOARD };
                retDown.U.ki = new KEYBDINPUT { wVk = 0x0D, dwFlags = 0 };
                inputs.Add(retDown);
                var retUp = new INPUT { type = INPUT_KEYBOARD };
                retUp.U.ki = new KEYBDINPUT { wVk = 0x0D, dwFlags = KEYEVENTF_KEYUP };
                inputs.Add(retUp);
                continue;
            }
            var down = new INPUT { type = INPUT_KEYBOARD };
            down.U.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE };
            inputs.Add(down);
            var up = new INPUT { type = INPUT_KEYBOARD };
            up.U.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
            inputs.Add(up);
        }
        SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        if (restoreHostHwnd != IntPtr.Zero && IsWindow(restoreHostHwnd)) {
            System.Threading.Thread.Sleep(35);
            FocusWindow(restoreHostHwnd);
        }
    }

    private static ImageCodecInfo _jpegCodec = null;

    private static ImageCodecInfo GetJpegCodec() {
        if (_jpegCodec != null) return _jpegCodec;
        ImageCodecInfo[] codecs = ImageCodecInfo.GetImageEncoders();
        foreach (ImageCodecInfo c in codecs) {
            if (c.MimeType == "image/jpeg") {
                _jpegCodec = c;
                return c;
            }
        }
        return null;
    }

    private static string EncodeBitmapToBase64Jpeg(Bitmap src, int maxWidth, int quality) {
        int q = Math.Max(40, Math.Min(92, quality <= 0 ? 72 : quality));
        int w = src.Width;
        int h = src.Height;
        Bitmap finalBmp = src;
        if (maxWidth > 0 && w > maxWidth) {
            int nh = Math.Max(1, (int)Math.Round(h * ((double)maxWidth / w)));
            finalBmp = new Bitmap(maxWidth, nh, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(finalBmp)) {
                g.CompositingQuality = CompositingQuality.HighSpeed;
                g.InterpolationMode = InterpolationMode.Bilinear;
                g.SmoothingMode = SmoothingMode.HighSpeed;
                g.PixelOffsetMode = PixelOffsetMode.HighSpeed;
                g.DrawImage(src, 0, 0, maxWidth, nh);
            }
        }
        try {
            using (var ms = new MemoryStream()) {
                ImageCodecInfo codec = GetJpegCodec();
                if (codec != null) {
                    using (var ep = new EncoderParameters(1)) {
                        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)q);
                        finalBmp.Save(ms, codec, ep);
                    }
                } else {
                    finalBmp.Save(ms, ImageFormat.Jpeg);
                }
                return Convert.ToBase64String(ms.ToArray());
            }
        } finally {
            if (!ReferenceEquals(finalBmp, src)) finalBmp.Dispose();
        }
    }

    public static string CaptureWindowBase64Png(IntPtr hWnd, int maxWidth) {
        if (!IsWindow(hWnd)) return "";
        RECT r = GetAccurateRect(hWnd);
        int w = r.Right - r.Left;
        int h = r.Bottom - r.Top;
        if (w <= 0 || h <= 0) return "";
        using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
            using (var g = Graphics.FromImage(bmp)) {
                IntPtr hdc = g.GetHdc();
                try {
                    PrintWindow(hWnd, hdc, 2);
                } finally {
                    g.ReleaseHdc(hdc);
                }
            }
            Bitmap finalBmp = bmp;
            if (maxWidth > 0 && w > maxWidth) {
                int nh = Math.Max(1, (int)Math.Round(h * ((double)maxWidth / w)));
                finalBmp = new Bitmap(bmp, new Size(maxWidth, nh));
            }
            try {
                using (var ms = new MemoryStream()) {
                    finalBmp.Save(ms, ImageFormat.Png);
                    return Convert.ToBase64String(ms.ToArray());
                }
            } finally {
                if (!ReferenceEquals(finalBmp, bmp)) finalBmp.Dispose();
            }
        }
    }

    public static string CaptureWindowBase64Jpeg(IntPtr hWnd, int maxWidth, int quality) {
        if (!IsWindow(hWnd)) return "";
        RECT r = GetAccurateRect(hWnd);
        int w = r.Right - r.Left;
        int h = r.Bottom - r.Top;
        if (w <= 0 || h <= 0) return "";
        using (var bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
            using (var g = Graphics.FromImage(bmp)) {
                IntPtr hdc = g.GetHdc();
                try {
                    PrintWindow(hWnd, hdc, 2);
                } finally {
                    g.ReleaseHdc(hdc);
                }
            }
            return EncodeBitmapToBase64Jpeg(bmp, maxWidth, quality);
        }
    }

    private static void MoveCursorPointImmediate(int cx, int cy, int sw, int sh) {
        int absX = Math.Max(0, Math.Min(65535, (int)Math.Round(cx * 65535.0 / Math.Max(1, sw - 1))));
        int absY = Math.Max(0, Math.Min(65535, (int)Math.Round(cy * 65535.0 / Math.Max(1, sh - 1))));
        var moveInp = new INPUT[] {
            new INPUT {
                type = INPUT_MOUSE,
                U = new InputUnion {
                    mi = new MOUSEINPUT {
                        dx = absX,
                        dy = absY,
                        dwFlags = MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE
                    }
                }
            }
        };
        SendInput(1, moveInp, Marshal.SizeOf(typeof(INPUT)));
        SetCursorPos(cx, cy);
    }

    public static void MoveCursorVisible(int targetX, int targetY, int steps) {
        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        POINT start;
        if (!GetCursorPos(out start)) {
            start = new POINT { X = targetX, Y = targetY };
        }
        int totalSteps = Math.Max(1, Math.Min(5, steps > 5 ? 5 : steps));
        double dxTotal = targetX - start.X;
        double dyTotal = targetY - start.Y;
        if (Math.Abs(dxTotal) < 20 && Math.Abs(dyTotal) < 20) {
            totalSteps = 1;
        }
        bool hiRes = false;
        try {
            hiRes = (timeBeginPeriod(1) == 0);
            for (int i = 1; i <= totalSteps; i++) {
                double p = (double)i / totalSteps;
                double eased = 1.0 - Math.Pow(1.0 - p, 2.2);
                int cx = start.X + (int)Math.Round(dxTotal * eased);
                int cy = start.Y + (int)Math.Round(dyTotal * eased);
                MoveCursorPointImmediate(cx, cy, sw, sh);
                if (totalSteps > 1 && i < totalSteps) {
                    System.Threading.Thread.Sleep(3);
                }
            }
        } finally {
            if (hiRes) {
                try { timeEndPeriod(1); } catch {}
            }
        }
    }

    public static void SendScreenMouse(string action, double normX, double normY, string button, int deltaY) {
        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        int sx = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, normX)) * (sw - 1));
        int sy = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, normY)) * (sh - 1));

        MoveCursorVisible(sx, sy, action == "move" ? 4 : 5);
        System.Threading.Thread.Sleep(6);

        if (action == "move") return;

        var inputs = new List<INPUT>();
        Action<uint, uint> pushMouse = (flags, data) => {
            var inp = new INPUT { type = INPUT_MOUSE };
            inp.U.mi = new MOUSEINPUT { dwFlags = flags, mouseData = data };
            inputs.Add(inp);
        };

        uint downFlag = button == "right" ? MOUSEEVENTF_RIGHTDOWN : (button == "middle" ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_LEFTDOWN);
        uint upFlag = button == "right" ? MOUSEEVENTF_RIGHTUP : (button == "middle" ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_LEFTUP);

        if (action == "wheel") {
            int wheelAmt = deltaY > 0 ? -120 : 120;
            pushMouse(MOUSEEVENTF_WHEEL, (uint)wheelAmt);
        } else if (action == "rightclick") {
            pushMouse(MOUSEEVENTF_RIGHTDOWN, 0);
            pushMouse(MOUSEEVENTF_RIGHTUP, 0);
        } else if (action == "dblclick") {
            var click1 = new INPUT[] {
                new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTDOWN } } },
                new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = MOUSEEVENTF_LEFTUP } } }
            };
            SendInput((uint)click1.Length, click1, Marshal.SizeOf(typeof(INPUT)));
            System.Threading.Thread.Sleep(24);
            SendInput((uint)click1.Length, click1, Marshal.SizeOf(typeof(INPUT)));
        } else if (action == "click") {
            pushMouse(downFlag, 0);
            pushMouse(upFlag, 0);
        }

        if (inputs.Count > 0) {
            SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
        }
    }

    public static void SendScreenDrag(double fromNormX, double fromNormY, double toNormX, double toNormY, string button, int steps) {
        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        int sx1 = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, fromNormX)) * (sw - 1));
        int sy1 = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, fromNormY)) * (sh - 1));
        int sx2 = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, toNormX)) * (sw - 1));
        int sy2 = (int)Math.Round(Math.Max(0.0, Math.Min(1.0, toNormY)) * (sh - 1));
        int clampedSteps = Math.Max(4, Math.Min(20, steps <= 0 ? 10 : steps));

        uint downFlag = button == "right" ? MOUSEEVENTF_RIGHTDOWN : (button == "middle" ? MOUSEEVENTF_MIDDLEDOWN : MOUSEEVENTF_LEFTDOWN);
        uint upFlag = button == "right" ? MOUSEEVENTF_RIGHTUP : (button == "middle" ? MOUSEEVENTF_MIDDLEUP : MOUSEEVENTF_LEFTUP);

        MoveCursorVisible(sx1, sy1, 5);
        System.Threading.Thread.Sleep(10);
        var downArr = new INPUT[] {
            new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = downFlag } } }
        };
        SendInput(1, downArr, Marshal.SizeOf(typeof(INPUT)));

        bool hiRes = false;
        try {
            hiRes = (timeBeginPeriod(1) == 0);
            for (int i = 1; i <= clampedSteps; i++) {
                double t = (double)i / clampedSteps;
                int cx = sx1 + (int)Math.Round((sx2 - sx1) * t);
                int cy = sy1 + (int)Math.Round((sy2 - sy1) * t);
                MoveCursorPointImmediate(cx, cy, sw, sh);
                System.Threading.Thread.Sleep(8);
            }
        } finally {
            if (hiRes) {
                try { timeEndPeriod(1); } catch {}
            }
        }

        var upArr = new INPUT[] {
            new INPUT { type = INPUT_MOUSE, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = upFlag } } }
        };
        SendInput(1, upArr, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void SendGlobalVkCombo(ushort vk, bool ctrl, bool alt, bool shift, bool meta) {
        var inputs = new List<INPUT>();
        Action<ushort, uint> addKey = (k, flags) => {
            var inp = new INPUT { type = INPUT_KEYBOARD };
            inp.U.ki = new KEYBDINPUT { wVk = k, dwFlags = flags };
            inputs.Add(inp);
        };
        if (ctrl) addKey(0x11, 0);
        if (alt) addKey(0x12, 0);
        if (shift) addKey(0x10, 0);
        if (meta) addKey(0x5B, 0);
        addKey(vk, 0);
        addKey(vk, KEYEVENTF_KEYUP);
        if (meta) addKey(0x5B, KEYEVENTF_KEYUP);
        if (shift) addKey(0x10, KEYEVENTF_KEYUP);
        if (alt) addKey(0x12, KEYEVENTF_KEYUP);
        if (ctrl) addKey(0x11, KEYEVENTF_KEYUP);
        SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
    }

    public static void SendGlobalUnicodeText(string text) {
        if (string.IsNullOrEmpty(text)) return;
        var inputs = new List<INPUT>();
        foreach (char ch in text) {
            if (ch == '\r') continue;
            if (ch == '\n') {
                var retDown = new INPUT { type = INPUT_KEYBOARD };
                retDown.U.ki = new KEYBDINPUT { wVk = 0x0D, dwFlags = 0 };
                inputs.Add(retDown);
                var retUp = new INPUT { type = INPUT_KEYBOARD };
                retUp.U.ki = new KEYBDINPUT { wVk = 0x0D, dwFlags = KEYEVENTF_KEYUP };
                inputs.Add(retUp);
                continue;
            }
            var down = new INPUT { type = INPUT_KEYBOARD };
            down.U.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE };
            inputs.Add(down);
            var up = new INPUT { type = INPUT_KEYBOARD };
            up.U.ki = new KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP };
            inputs.Add(up);
        }
        SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
    }

    public static string CaptureScreenBase64Png(int maxWidth) {
        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        using (var bmp = new Bitmap(sw, sh, PixelFormat.Format32bppArgb)) {
            using (var g = Graphics.FromImage(bmp)) {
                g.CopyFromScreen(0, 0, 0, 0, new Size(sw, sh), CopyPixelOperation.SourceCopy);
            }
            Bitmap finalBmp = bmp;
            if (maxWidth > 0 && sw > maxWidth) {
                int nh = Math.Max(1, (int)Math.Round(sh * ((double)maxWidth / sw)));
                finalBmp = new Bitmap(bmp, new Size(maxWidth, nh));
            }
            try {
                using (var ms = new MemoryStream()) {
                    finalBmp.Save(ms, ImageFormat.Png);
                    return Convert.ToBase64String(ms.ToArray());
                }
            } finally {
                if (!ReferenceEquals(finalBmp, bmp)) finalBmp.Dispose();
            }
        }
    }

    public static string CaptureScreenBase64Jpeg(int maxWidth, int quality) {
        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        using (var bmp = new Bitmap(sw, sh, PixelFormat.Format24bppRgb)) {
            using (var g = Graphics.FromImage(bmp)) {
                g.CopyFromScreen(0, 0, 0, 0, new Size(sw, sh), CopyPixelOperation.SourceCopy);
            }
            return EncodeBitmapToBase64Jpeg(bmp, maxWidth, quality);
        }
    }

    public class PopupCandidate {
        public string hwnd;
        public int pid;
        public string title;
        public string className;
        public string processName;
        public string kind;
        public int x;
        public int y;
        public int width;
        public int height;
        public bool overlaysTarget;
    }

    public static List<PopupCandidate> FindPopupsAndNotices(IntPtr targetHwnd, int excludePid) {
        var list = new List<PopupCandidate>();
        var seen = new HashSet<long>();
        int sw = Math.Max(1, GetSystemMetrics(0));
        int sh = Math.Max(1, GetSystemMetrics(1));
        uint targetPid = 0;
        if (targetHwnd != IntPtr.Zero && IsWindow(targetHwnd)) {
            GetWindowThreadProcessId(targetHwnd, out targetPid);
        }
        IntPtr lastPopup = (targetHwnd != IntPtr.Zero && IsWindow(targetHwnd)) ? GetLastActivePopup(targetHwnd) : IntPtr.Zero;
        IntPtr enabledPopup = (targetHwnd != IntPtr.Zero && IsWindow(targetHwnd)) ? GetWindow(targetHwnd, GW_ENABLEDPOPUP) : IntPtr.Zero;
        IntPtr fgHwnd = GetForegroundWindow();

        EnumWindows((hWnd, lParam) => {
            if (list.Count >= 5) return false;
            if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
            if (hWnd == targetHwnd) return true;
            int cloaked = 0;
            try { DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, Marshal.SizeOf(typeof(int))); } catch {}
            if (cloaked != 0) return true;

            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            if (excludePid > 0 && pid == (uint)excludePid) return true;

            RECT r = GetAccurateRect(hWnd);
            int w = r.Right - r.Left;
            int h = r.Bottom - r.Top;
            if (w < 80 || h < 45 || (w >= sw - 8 && h >= sh - 48)) return true;

            var clsSb = new StringBuilder(128);
            GetClassName(hWnd, clsSb, clsSb.Capacity);
            string cls = clsSb.ToString().Trim();
            if (cls == "Shell_TrayWnd" || cls == "Progman" || cls == "WorkerW" || cls == "Windows.UI.Input.InputSite.WindowClass") return true;

            int len = GetWindowTextLength(hWnd);
            string title = "";
            if (len > 0) {
                var tSb = new StringBuilder(len + 1);
                GetWindowText(hWnd, tSb, tSb.Capacity);
                title = tSb.ToString().Trim();
            }
            string titleLow = title.ToLowerInvariant();
            string clsLow = cls.ToLowerInvariant();
            IntPtr owner = GetWindow(hWnd, GW_OWNER);
            int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
            bool isTopmost = (exStyle & WS_EX_TOPMOST) != 0;

            bool isDialogClass = (cls == "#32770" || clsLow.Contains("dialog") || clsLow.Contains("bosa_sdm") || clsLow.Contains("taskdialog") || clsLow.Contains("credential"));
            bool isOwnedByTarget = (targetHwnd != IntPtr.Zero && (owner == targetHwnd || hWnd == lastPopup || hWnd == enabledPopup));
            bool isSamePidPopup = (targetPid > 0 && pid == targetPid && hWnd == fgHwnd && (w < (int)(sw * 0.85) || h < (int)(sh * 0.85)));
            bool isToastTitle = (titleLow.Contains("new notification") || titleLow.Contains("notifikasi") || titleLow.Contains("notification") || titleLow.Contains("windows security") || titleLow.Contains("smartscreen") || titleLow.Contains("user account control"));
            bool isBottomRightToast = (isTopmost && cls == "Windows.UI.Core.CoreWindow" && w <= 560 && h <= 360 && r.Left >= (int)(sw * 0.45) && r.Top >= (int)(sh * 0.35));

            if (!isDialogClass && !isOwnedByTarget && !isSamePidPopup && !isToastTitle && !isBottomRightToast) {
                return true;
            }
            if (!seen.Add(hWnd.ToInt64())) return true;

            string procName = "";
            try {
                var p = Process.GetProcessById((int)pid);
                procName = p.ProcessName;
            } catch {}

            string kind = (isToastTitle || isBottomRightToast)
                ? "toast_notification"
                : (isDialogClass || isOwnedByTarget ? "modal_dialog" : "popup_window");

            list.Add(new PopupCandidate {
                hwnd = hWnd.ToInt64().ToString(),
                pid = (int)pid,
                title = string.IsNullOrEmpty(title) ? cls : title,
                className = cls,
                processName = procName,
                kind = kind,
                x = r.Left,
                y = r.Top,
                width = w,
                height = h,
                overlaysTarget = (isOwnedByTarget || isSamePidPopup || isDialogClass || hWnd == fgHwnd)
            });
            return true;
        }, IntPtr.Zero);

        return list;
    }
}
"@

[FrameMuseWin32]::EnableDpiAwareness()

$script:UiaAvailable = $false
try {
    Add-Type -AssemblyName UIAutomationClient -ErrorAction Stop
    Add-Type -AssemblyName UIAutomationTypes -ErrorAction Stop
    Add-Type -AssemblyName WindowsBase -ErrorAction Stop
    Add-Type -ReferencedAssemblies @('UIAutomationClient', 'UIAutomationTypes', 'WindowsBase') -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Windows;
using System.Windows.Automation;

public static class FrameMuseUia {
    public class UiItem {
        public string id;
        public string name;
        public string controlType;
        public string automationId;
        public double normX;
        public double normY;
        public double normW;
        public double normH;
        public bool isEnabled;
        public string value;
        public bool hasKeyboardFocus;
    }

    private static readonly HashSet<string> InteractiveTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Button", "Edit", "MenuItem", "TabItem", "CheckBox", "RadioButton",
        "ComboBox", "ListItem", "Slider", "Hyperlink", "SplitButton",
        "TreeItem", "DataItem", "Thumb", "Document"
    };

    public static List<UiItem> InspectElements(IntPtr hWnd, int winLeft, int winTop, int winWidth, int winHeight, int maxNodes, int timeoutMs) {
        var results = new List<UiItem>();
        if (winWidth < 10 || winHeight < 10) return results;
        int limit = Math.Max(10, Math.Min(200, maxNodes <= 0 ? 110 : maxNodes));
        int budget = Math.Max(150, Math.Min(2000, timeoutMs <= 0 ? 700 : timeoutMs));

        AutomationElement root = null;
        try {
            root = AutomationElement.FromHandle(hWnd);
        } catch {
            return results;
        }
        if (root == null) return results;

        var sw = Stopwatch.StartNew();
        var walker = TreeWalker.ControlViewWalker;
        var queue = new Queue<Tuple<AutomationElement, int>>();
        var seenBoxes = new HashSet<string>();
        queue.Enqueue(Tuple.Create(root, 0));
        int idx = 0;

        while (queue.Count > 0 && results.Count < limit && sw.ElapsedMilliseconds < budget) {
            var pair = queue.Dequeue();
            var el = pair.Item1;
            int depth = pair.Item2;

            if (depth > 0) {
                try {
                    if (!el.Current.IsOffscreen) {
                        Rect br = el.Current.BoundingRectangle;
                        if (!br.IsEmpty && !double.IsInfinity(br.Left) && !double.IsInfinity(br.Top) && br.Width >= 8 && br.Height >= 8) {
                            string rawType = el.Current.ControlType != null ? el.Current.ControlType.ProgrammaticName : "";
                            string cType = rawType.StartsWith("ControlType.") ? rawType.Substring(12) : rawType;
                            string name = (el.Current.Name ?? "").Trim();
                            string autoId = (el.Current.AutomationId ?? "").Trim();

                            if (InteractiveTypes.Contains(cType) && (!string.IsNullOrEmpty(name) || !string.IsNullOrEmpty(autoId) || cType == "Edit" || cType == "Slider")) {
                                double nx = (br.Left - winLeft) / (double)winWidth;
                                double ny = (br.Top - winTop) / (double)winHeight;
                                double nw = br.Width / (double)winWidth;
                                double nh = br.Height / (double)winHeight;

                                if (nx + nw > 0.0 && ny + nh > 0.0 && nx < 1.0 && ny < 1.0) {
                                    double cx = Math.Max(0.0, Math.Min(1.0, nx));
                                    double cy = Math.Max(0.0, Math.Min(1.0, ny));
                                    double cw = Math.Max(0.005, Math.Min(1.0 - cx, nw));
                                    double ch = Math.Max(0.005, Math.Min(1.0 - cy, nh));
                                    string dedupKey = string.Format("{0}:{1}:{2}:{3}:{4}", cType, (int)(cx * 200), (int)(cy * 200), (int)(cw * 200), (int)(ch * 200));
                                    if (seenBoxes.Add(dedupKey)) {
                                        string label = !string.IsNullOrEmpty(name) ? name : (!string.IsNullOrEmpty(autoId) ? autoId : cType);
                                        if (label.Length > 72) label = label.Substring(0, 72);
                                        string valStr = "";
                                        if (cType == "Edit" || cType == "ComboBox" || cType == "Document" || cType == "Slider") {
                                            try {
                                                if (!el.Current.IsPassword) {
                                                    object vpObj;
                                                    if (el.TryGetCurrentPattern(ValuePattern.Pattern, out vpObj)) {
                                                        var vp = vpObj as ValuePattern;
                                                        if (vp != null && !string.IsNullOrEmpty(vp.Current.Value)) {
                                                            valStr = vp.Current.Value.Trim();
                                                            if (valStr.Length > 100) valStr = valStr.Substring(0, 100);
                                                        }
                                                    }
                                                }
                                            } catch {}
                                        }
                                        bool focused = false;
                                        try { focused = el.Current.HasKeyboardFocus; } catch {}
                                        results.Add(new UiItem {
                                            id = "uia-" + (++idx).ToString(),
                                            name = label,
                                            controlType = cType,
                                            automationId = autoId,
                                            normX = Math.Round(cx, 4),
                                            normY = Math.Round(cy, 4),
                                            normW = Math.Round(cw, 4),
                                            normH = Math.Round(ch, 4),
                                            isEnabled = el.Current.IsEnabled,
                                            value = valStr,
                                            hasKeyboardFocus = focused
                                        });
                                    }
                                }
                            }
                        }
                    }
                } catch {}
            }

            if (depth < 7 && sw.ElapsedMilliseconds < budget) {
                try {
                    var child = walker.GetFirstChild(el);
                    int childCount = 0;
                    while (child != null && childCount < 65 && sw.ElapsedMilliseconds < budget) {
                        queue.Enqueue(Tuple.Create(child, depth + 1));
                        childCount++;
                        child = walker.GetNextSibling(child);
                    }
                } catch {}
            }
        }

        results.Sort((a, b) => {
            int rowCmp = ((int)(a.normY * 24)).CompareTo((int)(b.normY * 24));
            if (rowCmp != 0) return rowCmp;
            return a.normX.CompareTo(b.normX);
        });
        return results;
    }

    public class PopupContent {
        public string messageText;
        public List<UiItem> buttons;
    }

    public static PopupContent ReadPopupContent(IntPtr hWnd, int screenWidth, int screenHeight, int timeoutMs) {
        var content = new PopupContent {
            messageText = "",
            buttons = new List<UiItem>()
        };
        if (screenWidth < 10 || screenHeight < 10) return content;
        int budget = Math.Max(80, Math.Min(450, timeoutMs <= 0 ? 180 : timeoutMs));
        AutomationElement root = null;
        try {
            root = AutomationElement.FromHandle(hWnd);
        } catch {
            return content;
        }
        if (root == null) return content;

        var sw = Stopwatch.StartNew();
        var walker = TreeWalker.ControlViewWalker;
        var queue = new Queue<Tuple<AutomationElement, int>>();
        var texts = new List<string>();
        var seenText = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        queue.Enqueue(Tuple.Create(root, 0));
        int btnIdx = 0;

        while (queue.Count > 0 && sw.ElapsedMilliseconds < budget && (texts.Count < 14 || content.buttons.Count < 12)) {
            var pair = queue.Dequeue();
            var el = pair.Item1;
            int depth = pair.Item2;

            if (depth > 0) {
                try {
                    string rawType = el.Current.ControlType != null ? el.Current.ControlType.ProgrammaticName : "";
                    string cType = rawType.StartsWith("ControlType.") ? rawType.Substring(12) : rawType;
                    string name = (el.Current.Name ?? "").Trim();
                    string autoId = (el.Current.AutomationId ?? "").Trim();

                    if ((cType == "Text" || cType == "Document" || cType == "StatusBar" || cType == "ToolTip") && !string.IsNullOrEmpty(name)) {
                        if (seenText.Add(name) && texts.Count < 14) {
                            texts.Add(name.Length > 180 ? name.Substring(0, 180) : name);
                        }
                    } else if (InteractiveTypes.Contains(cType) && content.buttons.Count < 12) {
                        Rect br = el.Current.BoundingRectangle;
                        if (!br.IsEmpty && !double.IsInfinity(br.Left) && !double.IsInfinity(br.Top) && br.Width >= 8 && br.Height >= 8) {
                            double nx = Math.Max(0.0, Math.Min(1.0, br.Left / (double)screenWidth));
                            double ny = Math.Max(0.0, Math.Min(1.0, br.Top / (double)screenHeight));
                            double nw = Math.Max(0.005, Math.Min(1.0 - nx, br.Width / (double)screenWidth));
                            double nh = Math.Max(0.005, Math.Min(1.0 - ny, br.Height / (double)screenHeight));
                            string label = !string.IsNullOrEmpty(name) ? name : (!string.IsNullOrEmpty(autoId) ? autoId : cType);
                            if (label.Length > 72) label = label.Substring(0, 72);
                            bool focused = false;
                            try { focused = el.Current.HasKeyboardFocus; } catch {}
                            content.buttons.Add(new UiItem {
                                id = "popup-" + (++btnIdx).ToString(),
                                name = label,
                                controlType = cType,
                                automationId = autoId,
                                normX = Math.Round(nx, 4),
                                normY = Math.Round(ny, 4),
                                normW = Math.Round(nw, 4),
                                normH = Math.Round(nh, 4),
                                isEnabled = el.Current.IsEnabled,
                                value = "",
                                hasKeyboardFocus = focused
                            });
                        }
                    }
                } catch {}
            }

            if (depth < 6 && sw.ElapsedMilliseconds < budget) {
                try {
                    var child = walker.GetFirstChild(el);
                    int childCount = 0;
                    while (child != null && childCount < 45 && sw.ElapsedMilliseconds < budget) {
                        queue.Enqueue(Tuple.Create(child, depth + 1));
                        childCount++;
                        child = walker.GetNextSibling(child);
                    }
                } catch {}
            }
        }

        string joined = string.Join(" | ", texts.ToArray());
        content.messageText = joined.Length > 480 ? joined.Substring(0, 480) : joined;
        return content;
    }
}
"@
    $script:UiaAvailable = $true
} catch {
    $script:UiaAvailable = $false
}

function Write-JsonLine($obj) {
    [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
    [Console]::Out.Flush()
}

Write-JsonLine @{ ready = $true }

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    $req = $null
    try {
        $req = $line | ConvertFrom-Json
        $id = $req.id
        $cmd = $req.cmd
        switch ($cmd) {
            'listWindows' {
                $excludePid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
                $wins = [FrameMuseWin32]::ListWindows($excludePid)
                $arr = @()
                foreach ($w in $wins) {
                    $arr += @{
                        hwnd = $w.hwnd
                        pid = $w.pid
                        title = $w.title
                        processName = $w.processName
                        executablePath = $w.executablePath
                        bounds = @{ x = $w.x; y = $w.y; width = $w.width; height = $w.height }
                        isMinimized = $w.isMinimized
                        isMaximized = $w.isMaximized
                    }
                }
                Write-JsonLine @{ id = $id; ok = $true; data = $arr }
            }
            'windowAction' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $act = [string]$req.action
                if (-not [FrameMuseWin32]::IsWindow($hwnd)) {
                    Write-JsonLine @{ id = $id; ok = $false; error = 'Jendela aplikasi sudah ditutup.' }
                    break
                }
                switch ($act) {
                    'focus' { [void][FrameMuseWin32]::FocusWindow($hwnd) }
                    'restore' { [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_RESTORE) }
                    'restore-silent' { [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_SHOWNOACTIVATE) }
                    'minimize' { [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_MINIMIZE) }
                    'maximize' { [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_MAXIMIZE) }
                    'snap-left' {
                        [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_RESTORE)
                        $sw = [Math]::Max(800, [FrameMuseWin32]::GetSystemMetrics(0))
                        $sh = [Math]::Max(600, [FrameMuseWin32]::GetSystemMetrics(1)) - 44
                        [void][FrameMuseWin32]::SetWindowPos($hwnd, [FrameMuseWin32]::HWND_NOTOPMOST, 0, 0, [int]($sw / 2), $sh, [FrameMuseWin32]::SWP_SHOWWINDOW)
                        [void][FrameMuseWin32]::FocusWindow($hwnd)
                    }
                    'snap-right' {
                        [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_RESTORE)
                        $sw = [Math]::Max(800, [FrameMuseWin32]::GetSystemMetrics(0))
                        $sh = [Math]::Max(600, [FrameMuseWin32]::GetSystemMetrics(1)) - 44
                        $half = [int]($sw / 2)
                        [void][FrameMuseWin32]::SetWindowPos($hwnd, [FrameMuseWin32]::HWND_NOTOPMOST, $half, 0, $half, $sh, [FrameMuseWin32]::SWP_SHOWWINDOW)
                        [void][FrameMuseWin32]::FocusWindow($hwnd)
                    }
                    'close' { [void][FrameMuseWin32]::PostMessage($hwnd, [FrameMuseWin32]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero) }
                    'kill' {
                        [uint32]$pidVal = 0
                        [void][FrameMuseWin32]::GetWindowThreadProcessId($hwnd, [ref]$pidVal)
                        if ($pidVal -gt 0) { Stop-Process -Id $pidVal -Force -ErrorAction SilentlyContinue }
                    }
                }
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'positionWindow' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                if (-not [FrameMuseWin32]::IsWindow($hwnd)) {
                    Write-JsonLine @{ id = $id; ok = $false; error = 'Jendela aplikasi tidak ditemukan.' }
                    break
                }
                if ([FrameMuseWin32]::IsIconic($hwnd)) {
                    [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_RESTORE)
                }
                $insertAfter = if ($req.topmost) { [FrameMuseWin32]::HWND_TOPMOST } else { [FrameMuseWin32]::HWND_NOTOPMOST }
                $flags = [FrameMuseWin32]::SWP_SHOWWINDOW
                if ($req.noActivate) { $flags = $flags -bor [FrameMuseWin32]::SWP_NOACTIVATE }
                [void][FrameMuseWin32]::SetWindowPos($hwnd, $insertAfter, [int]$req.x, [int]$req.y, [int]$req.width, [int]$req.height, $flags)
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'undockWindow' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                if ([FrameMuseWin32]::IsWindow($hwnd)) {
                    $flags = [FrameMuseWin32]::SWP_NOACTIVATE
                    if ($req.hasOriginal) {
                        [void][FrameMuseWin32]::SetWindowPos($hwnd, [FrameMuseWin32]::HWND_NOTOPMOST, [int]$req.x, [int]$req.y, [int]$req.width, [int]$req.height, $flags)
                    } else {
                        $flags = $flags -bor [FrameMuseWin32]::SWP_NOMOVE -bor [FrameMuseWin32]::SWP_NOSIZE
                        [void][FrameMuseWin32]::SetWindowPos($hwnd, [FrameMuseWin32]::HWND_NOTOPMOST, 0, 0, 0, 0, $flags)
                    }
                }
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendMouse' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $restoreHost = if ($req.restoreHostHwnd) { [IntPtr][Int64]$req.restoreHostHwnd } else { [IntPtr]::Zero }
                [FrameMuseWin32]::SendMouseClick(
                    $hwnd,
                    [string]$req.action,
                    [double]$req.normX,
                    [double]$req.normY,
                    [string]$req.button,
                    [int]$req.deltaY,
                    [bool]$req.backgroundMode,
                    $restoreHost
                )
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendDrag' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $restoreHost = if ($req.restoreHostHwnd) { [IntPtr][Int64]$req.restoreHostHwnd } else { [IntPtr]::Zero }
                $steps = if ($req.steps) { [int]$req.steps } else { 10 }
                [FrameMuseWin32]::SendMouseDrag(
                    $hwnd,
                    [double]$req.fromNormX,
                    [double]$req.fromNormY,
                    [double]$req.toNormX,
                    [double]$req.toNormY,
                    [string]$req.button,
                    $steps,
                    [bool]$req.backgroundMode,
                    $restoreHost
                )
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendKey' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $restoreHost = if ($req.restoreHostHwnd) { [IntPtr][Int64]$req.restoreHostHwnd } else { [IntPtr]::Zero }
                [FrameMuseWin32]::SendVkCombo(
                    $hwnd,
                    [uint16]$req.vk,
                    [bool]$req.ctrl,
                    [bool]$req.alt,
                    [bool]$req.shift,
                    [bool]$req.meta,
                    $restoreHost
                )
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendText' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $restoreHost = if ($req.restoreHostHwnd) { [IntPtr][Int64]$req.restoreHostHwnd } else { [IntPtr]::Zero }
                [FrameMuseWin32]::SendUnicodeText($hwnd, [string]$req.text, $restoreHost)
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'capturePng' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $maxW = if ($req.maxWidth) { [int]$req.maxWidth } else { 1280 }
                $b64 = [FrameMuseWin32]::CaptureWindowBase64Png($hwnd, $maxW)
                Write-JsonLine @{ id = $id; ok = ($b64.Length -gt 0); data = $b64 }
            }
            'inspectUiElements' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                if (-not $script:UiaAvailable -or -not [FrameMuseWin32]::IsWindow($hwnd)) {
                    Write-JsonLine @{ id = $id; ok = $true; data = @() }
                    break
                }
                if ([FrameMuseWin32]::IsIconic($hwnd)) {
                    [void][FrameMuseWin32]::ShowWindow($hwnd, [FrameMuseWin32]::SW_SHOWNOACTIVATE)
                    Start-Sleep -Milliseconds 60
                }
                $rect = [FrameMuseWin32]::GetAccurateRect($hwnd)
                $w = $rect.Right - $rect.Left
                $h = $rect.Bottom - $rect.Top
                $maxNodes = if ($req.maxNodes) { [int]$req.maxNodes } else { 110 }
                $items = [FrameMuseUia]::InspectElements($hwnd, $rect.Left, $rect.Top, $w, $h, $maxNodes, 750)
                $arr = @()
                foreach ($it in $items) {
                    $arr += @{
                        id = $it.id
                        name = $it.name
                        controlType = $it.controlType
                        automationId = $it.automationId
                        normX = $it.normX
                        normY = $it.normY
                        normW = $it.normW
                        normH = $it.normH
                        isEnabled = $it.isEnabled
                        value = $it.value
                        hasKeyboardFocus = $it.hasKeyboardFocus
                    }
                }
                Write-JsonLine @{ id = $id; ok = $true; data = $arr }
            }
            'sendScreenMouse' {
                [FrameMuseWin32]::SendScreenMouse(
                    [string]$req.action,
                    [double]$req.normX,
                    [double]$req.normY,
                    [string]$req.button,
                    [int]$req.deltaY
                )
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendScreenDrag' {
                $steps = if ($req.steps) { [int]$req.steps } else { 12 }
                [FrameMuseWin32]::SendScreenDrag(
                    [double]$req.fromNormX,
                    [double]$req.fromNormY,
                    [double]$req.toNormX,
                    [double]$req.toNormY,
                    [string]$req.button,
                    $steps
                )
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendGlobalKey' {
                [FrameMuseWin32]::SendGlobalVkCombo(
                    [uint16]$req.vk,
                    [bool]$req.ctrl,
                    [bool]$req.alt,
                    [bool]$req.shift,
                    [bool]$req.meta
                )
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'sendGlobalText' {
                [FrameMuseWin32]::SendGlobalUnicodeText([string]$req.text)
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'captureScreenPng' {
                $maxW = if ($req.maxWidth) { [int]$req.maxWidth } else { 1280 }
                $b64 = [FrameMuseWin32]::CaptureScreenBase64Png($maxW)
                Write-JsonLine @{ id = $id; ok = ($b64.Length -gt 0); data = $b64 }
            }
            'launchSmartApp' {
                $target = ([string]$req.target).Trim().Trim('"')
                $argsStr = if ($req.args) { [string]$req.args } else { '' }
                if ([string]::IsNullOrWhiteSpace($target)) {
                    Write-JsonLine @{ id = $id; ok = $false; error = 'Target aplikasi kosong.' }
                    break
                }
                $aliases = @{
                    'notepad' = 'notepad.exe'
                    'catatan' = 'notepad.exe'
                    'word' = 'winword.exe'
                    'microsoft word' = 'winword.exe'
                    'ms word' = 'winword.exe'
                    'winword' = 'winword.exe'
                    'excel' = 'excel.exe'
                    'microsoft excel' = 'excel.exe'
                    'powerpoint' = 'powerpnt.exe'
                    'ppt' = 'powerpnt.exe'
                    'calc' = 'calc.exe'
                    'calculator' = 'calc.exe'
                    'kalkulator' = 'calc.exe'
                    'paint' = 'mspaint.exe'
                    'mspaint' = 'mspaint.exe'
                    'explorer' = 'explorer.exe'
                    'file explorer' = 'explorer.exe'
                    'cmd' = 'cmd.exe'
                    'command prompt' = 'cmd.exe'
                    'powershell' = 'powershell.exe'
                    'terminal' = 'wt.exe'
                    'chrome' = 'chrome.exe'
                    'google chrome' = 'chrome.exe'
                    'edge' = 'msedge.exe'
                    'microsoft edge' = 'msedge.exe'
                    'settings' = 'ms-settings:'
                    'pengaturan' = 'ms-settings:'
                    'snipping tool' = 'snippingtool.exe'
                    'task manager' = 'taskmgr.exe'
                    'taskmgr' = 'taskmgr.exe'
                    'outlook' = 'outlook.exe'
                    'microsoft outlook' = 'outlook.exe'
                    'onenote' = 'onenote.exe'
                    'teams' = 'ms-teams.exe'
                    'microsoft teams' = 'ms-teams.exe'
                    'vscode' = 'code'
                    'vs code' = 'code'
                    'visual studio code' = 'code'
                    'firefox' = 'firefox.exe'
                    'brave' = 'brave.exe'
                    'whatsapp' = 'whatsapp:'
                    'telegram' = 'telegram.exe'
                    'discord' = 'discord.exe'
                    'slack' = 'slack.exe'
                    'zoom' = 'zoom.exe'
                    'spotify' = 'spotify.exe'
                    'obs' = 'obs64.exe'
                    'obs studio' = 'obs64.exe'
                    'vlc' = 'vlc.exe'
                    'control panel' = 'control.exe'
                    'registry' = 'regedit.exe'
                    'services' = 'services.msc'
                    'notepad++' = 'notepad++.exe'
                    'libreoffice' = 'soffice.exe'
                    'windows terminal' = 'wt.exe'
                    'store' = 'ms-windows-store:'
                    'microsoft store' = 'ms-windows-store:'
                    'clock' = 'ms-clock:'
                    'calendar' = 'outlookcal:'
                    'canva' = 'Canva.exe'
                    'photoshop' = 'Photoshop.exe'
                    'adobe photoshop' = 'Photoshop.exe'
                    'illustrator' = 'Illustrator.exe'
                    'adobe illustrator' = 'Illustrator.exe'
                    'premiere' = 'Adobe Premiere Pro.exe'
                    'premiere pro' = 'Adobe Premiere Pro.exe'
                    'after effects' = 'AfterFX.exe'
                    'lightroom' = 'Lightroom.exe'
                    'capcut' = 'CapCut.exe'
                    'capcut desktop' = 'CapCut.exe'
                    'figma' = 'Figma.exe'
                    'davinci' = 'Resolve.exe'
                    'davinci resolve' = 'Resolve.exe'
                    'resolve' = 'Resolve.exe'
                    'blender' = 'blender.exe'
                    'audacity' = 'Audacity.exe'
                    'cursor' = 'Cursor.exe'
                    'windsurf' = 'Windsurf.exe'
                    'postman' = 'Postman.exe'
                    'docker' = 'Docker Desktop.exe'
                    'vmix' = 'vMix64.exe'
                }
                $lower = $target.ToLowerInvariant()
                $resolved = $target
                if ($aliases.ContainsKey($lower)) {
                    $resolved = $aliases[$lower]
                } elseif (-not (Test-Path -LiteralPath $target) -and ($target -notmatch '^[a-zA-Z0-9-]+:$')) {
                    $exeGuess = if ($lower.EndsWith('.exe')) { $lower } else { "$lower.exe" }
                    $regPaths = @(
                        "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$exeGuess",
                        "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$exeGuess"
                    )
                    $regFound = $null
                    foreach ($rp in $regPaths) {
                        if (Test-Path $rp) {
                            $val = (Get-ItemProperty -Path $rp -ErrorAction SilentlyContinue).'(default)'
                            if ($val -and (Test-Path $val)) { $regFound = $val; break }
                        }
                    }
                    if ($regFound) {
                        $resolved = $regFound
                    } else {
                    $startDirs = @(
                        (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'),
                        (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
                        [Environment]::GetFolderPath('Desktop')
                    ) | Where-Object { $_ -and (Test-Path $_) }
                    $foundLnk = $null
                    foreach ($dir in $startDirs) {
                        $cand = Get-ChildItem -Path $dir -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue |
                            Where-Object { $_.BaseName -like "*$target*" } |
                            Sort-Object { $_.BaseName.Length } |
                            Select-Object -First 1
                        if ($cand) {
                            $foundLnk = $cand.FullName
                            break
                        }
                    }
                    if ($foundLnk) {
                        $resolved = $foundLnk
                    }
                    }
                }
                $proc = $null
                if ([string]::IsNullOrWhiteSpace($argsStr)) {
                    $proc = Start-Process -FilePath $resolved -PassThru -ErrorAction Stop
                } else {
                    $proc = Start-Process -FilePath $resolved -ArgumentList $argsStr -PassThru -ErrorAction Stop
                }
                $launchedPid = if ($proc -and $proc.Id) { [int]$proc.Id } else { 0 }
                Write-JsonLine @{ id = $id; ok = $true; data = @{ pid = $launchedPid; resolved = $resolved } }
            }
            'getForegroundWindow' {
                $fg = [FrameMuseWin32]::GetForegroundWindow()
                $sw = [Math]::Max(1, [FrameMuseWin32]::GetSystemMetrics(0))
                $sh = [Math]::Max(1, [FrameMuseWin32]::GetSystemMetrics(1))
                if ($fg -eq [IntPtr]::Zero -or -not [FrameMuseWin32]::IsWindow($fg)) {
                    Write-JsonLine @{ id = $id; ok = $true; data = $null }
                    break
                }
                [uint32]$fgPid = 0
                [void][FrameMuseWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid)
                $len = [FrameMuseWin32]::GetWindowTextLength($fg)
                $title = ''
                if ($len -gt 0) {
                    $sb = New-Object System.Text.StringBuilder ($len + 1)
                    [void][FrameMuseWin32]::GetWindowText($fg, $sb, $sb.Capacity)
                    $title = $sb.ToString().Trim()
                }
                $procName = ''
                try {
                    if ($fgPid -gt 0) {
                        $p = Get-Process -Id $fgPid -ErrorAction SilentlyContinue
                        if ($p) { $procName = $p.ProcessName }
                    }
                } catch {}
                $r = [FrameMuseWin32]::GetAccurateRect($fg)
                Write-JsonLine @{
                    id = $id
                    ok = $true
                    data = @{
                        hwnd = $fg.ToInt64().ToString()
                        pid = [int]$fgPid
                        title = $title
                        processName = $procName
                        bounds = @{
                            x = $r.Left
                            y = $r.Top
                            width = ($r.Right - $r.Left)
                            height = ($r.Bottom - $r.Top)
                        }
                        screenWidth = $sw
                        screenHeight = $sh
                    }
                }
            }
            'getClipboard' {
                $clip = ''
                try { $clip = Get-Clipboard -Raw -ErrorAction SilentlyContinue } catch {}
                if ($null -eq $clip) { $clip = '' }
                if ($clip.Length -gt 4000) { $clip = $clip.Substring(0, 4000) }
                Write-JsonLine @{ id = $id; ok = $true; data = $clip }
            }
            'setClipboard' {
                $val = if ($null -ne $req.text) { [string]$req.text } else { '' }
                Set-Clipboard -Value $val
                Write-JsonLine @{ id = $id; ok = $true }
            }
            'captureJpeg' {
                $hwnd = [IntPtr][Int64]$req.hwnd
                $maxW = if ($req.maxWidth) { [int]$req.maxWidth } else { 1024 }
                $qual = if ($req.quality) { [int]$req.quality } else { 72 }
                $b64 = [FrameMuseWin32]::CaptureWindowBase64Jpeg($hwnd, $maxW, $qual)
                Write-JsonLine @{ id = $id; ok = ($b64.Length -gt 0); data = $b64 }
            }
            'captureScreenJpeg' {
                $maxW = if ($req.maxWidth) { [int]$req.maxWidth } else { 1024 }
                $qual = if ($req.quality) { [int]$req.quality } else { 72 }
                $b64 = [FrameMuseWin32]::CaptureScreenBase64Jpeg($maxW, $qual)
                Write-JsonLine @{ id = $id; ok = ($b64.Length -gt 0); data = $b64 }
            }
            'getCursorState' {
                $sw = [Math]::Max(1, [FrameMuseWin32]::GetSystemMetrics(0))
                $sh = [Math]::Max(1, [FrameMuseWin32]::GetSystemMetrics(1))
                $pt = New-Object FrameMuseWin32+POINT
                [void][FrameMuseWin32]::GetCursorPos([ref]$pt)
                Write-JsonLine @{
                    id = $id
                    ok = $true
                    data = @{
                        x = $pt.X
                        y = $pt.Y
                        normX = [Math]::Round([Math]::Max(0, [Math]::Min(1000, ($pt.X / [double]$sw) * 1000)))
                        normY = [Math]::Round([Math]::Max(0, [Math]::Min(1000, ($pt.Y / [double]$sh) * 1000)))
                        screenWidth = $sw
                        screenHeight = $sh
                    }
                }
            }
            'observeDesktopFast' {
                $swClock = [System.Diagnostics.Stopwatch]::StartNew()
                $excludePid = if ($req.excludePid) { [int]$req.excludePid } else { 0 }
                $maxW = if ($req.maxWidth) { [int]$req.maxWidth } else { 1024 }
                $qual = if ($req.quality) { [int]$req.quality } else { 70 }
                $maxNodes = if ($req.maxNodes) { [int]$req.maxNodes } else { 75 }
                $targetHwnd = if ($req.targetHwnd) { [IntPtr][Int64]$req.targetHwnd } else { [IntPtr]::Zero }

                $sw = [Math]::Max(1, [FrameMuseWin32]::GetSystemMetrics(0))
                $sh = [Math]::Max(1, [FrameMuseWin32]::GetSystemMetrics(1))

                # 1. Live cursor position
                $pt = New-Object FrameMuseWin32+POINT
                [void][FrameMuseWin32]::GetCursorPos([ref]$pt)
                $cursorObj = @{
                    x = $pt.X
                    y = $pt.Y
                    normX = [Math]::Round([Math]::Max(0, [Math]::Min(1000, ($pt.X / [double]$sw) * 1000)))
                    normY = [Math]::Round([Math]::Max(0, [Math]::Min(1000, ($pt.Y / [double]$sh) * 1000)))
                    screenWidth = $sw
                    screenHeight = $sh
                }

                # 2. Foreground window
                $fgObj = $null
                $fg = [FrameMuseWin32]::GetForegroundWindow()
                if ($fg -ne [IntPtr]::Zero -and [FrameMuseWin32]::IsWindow($fg)) {
                    [uint32]$fgPid = 0
                    [void][FrameMuseWin32]::GetWindowThreadProcessId($fg, [ref]$fgPid)
                    $fgLen = [FrameMuseWin32]::GetWindowTextLength($fg)
                    $fgTitle = ''
                    if ($fgLen -gt 0) {
                        $sbFg = New-Object System.Text.StringBuilder ($fgLen + 1)
                        [void][FrameMuseWin32]::GetWindowText($fg, $sbFg, $sbFg.Capacity)
                        $fgTitle = $sbFg.ToString().Trim()
                    }
                    $fgProc = ''
                    try {
                        if ($fgPid -gt 0) {
                            $pFg = Get-Process -Id $fgPid -ErrorAction SilentlyContinue
                            if ($pFg) { $fgProc = $pFg.ProcessName }
                        }
                    } catch {}
                    $fgR = [FrameMuseWin32]::GetAccurateRect($fg)
                    $fgObj = @{
                        hwnd = $fg.ToInt64().ToString()
                        pid = [int]$fgPid
                        title = $fgTitle
                        processName = $fgProc
                        bounds = @{
                            x = $fgR.Left
                            y = $fgR.Top
                            width = ($fgR.Right - $fgR.Left)
                            height = ($fgR.Bottom - $fgR.Top)
                        }
                        screenWidth = $sw
                        screenHeight = $sh
                    }
                }

                # 3. Open windows
                $wins = [FrameMuseWin32]::ListWindows($excludePid)
                $winArr = @()
                foreach ($w in $wins) {
                    $winArr += @{
                        hwnd = $w.hwnd
                        pid = $w.pid
                        title = $w.title
                        processName = $w.processName
                        executablePath = $w.executablePath
                        bounds = @{ x = $w.x; y = $w.y; width = $w.width; height = $w.height }
                        isMinimized = $w.isMinimized
                        isMaximized = $w.isMaximized
                    }
                }

                # 4. Windows popups, modal dialogs, and toast notifications
                $rawPopups = [FrameMuseWin32]::FindPopupsAndNotices($targetHwnd, $excludePid)
                $popupArr = @()
                $hasOverlayPopup = $false
                foreach ($pop in $rawPopups) {
                    if ($pop.overlaysTarget) { $hasOverlayPopup = $true }
                    $msgText = ''
                    $btnArr = @()
                    if ($script:UiaAvailable -and $popupArr.Count -lt 3) {
                        $popPtr = [IntPtr][Int64]$pop.hwnd
                        $pc = [FrameMuseUia]::ReadPopupContent($popPtr, $sw, $sh, 150)
                        $msgText = $pc.messageText
                        foreach ($b in $pc.buttons) {
                            $btnArr += @{
                                id = $b.id
                                name = $b.name
                                controlType = $b.controlType
                                automationId = $b.automationId
                                normX = $b.normX
                                normY = $b.normY
                                normW = $b.normW
                                normH = $b.normH
                                isEnabled = $b.isEnabled
                                value = $b.value
                                hasKeyboardFocus = $b.hasKeyboardFocus
                            }
                        }
                    }
                    $popupArr += @{
                        hwnd = $pop.hwnd
                        title = $pop.title
                        processName = $pop.processName
                        kind = $pop.kind
                        messageText = $msgText
                        bounds = @{ x = $pop.x; y = $pop.y; width = $pop.width; height = $pop.height }
                        buttons = $btnArr
                    }
                }

                # 5. Fast direct JPEG screenshot (auto-switches to full-screen if a popup overlays target!)
                $capturedFullScreen = $true
                $jpegB64 = ''
                if ($targetHwnd -ne [IntPtr]::Zero -and [FrameMuseWin32]::IsWindow($targetHwnd) -and -not $hasOverlayPopup) {
                    if ([FrameMuseWin32]::IsIconic($targetHwnd)) {
                        [void][FrameMuseWin32]::ShowWindow($targetHwnd, [FrameMuseWin32]::SW_SHOWNOACTIVATE)
                        Start-Sleep -Milliseconds 40
                    }
                    $jpegB64 = [FrameMuseWin32]::CaptureWindowBase64Jpeg($targetHwnd, $maxW, $qual)
                    if ($jpegB64.Length -gt 0) { $capturedFullScreen = $false }
                }
                if ($jpegB64.Length -eq 0) {
                    $jpegB64 = [FrameMuseWin32]::CaptureScreenBase64Jpeg($maxW, $qual)
                    $capturedFullScreen = $true
                }

                # 6. Fast UIA inspection (tight 320ms budget)
                $uiArr = @()
                if ($script:UiaAvailable) {
                    $uiaHwnd = [IntPtr]::Zero
                    $projToScreen = $false
                    if (-not $capturedFullScreen -and $targetHwnd -ne [IntPtr]::Zero) {
                        $uiaHwnd = $targetHwnd
                        $projToScreen = $false
                    } elseif ($fg -ne [IntPtr]::Zero -and $fgObj -and $fgObj.pid -ne $excludePid) {
                        $uiaHwnd = $fg
                        $projToScreen = $true
                    } elseif ($targetHwnd -ne [IntPtr]::Zero -and [FrameMuseWin32]::IsWindow($targetHwnd)) {
                        $uiaHwnd = $targetHwnd
                        $projToScreen = $true
                    }
                    if ($uiaHwnd -ne [IntPtr]::Zero -and [FrameMuseWin32]::IsWindow($uiaHwnd)) {
                        $ur = [FrameMuseWin32]::GetAccurateRect($uiaHwnd)
                        $uw = $ur.Right - $ur.Left
                        $uh = $ur.Bottom - $ur.Top
                        if ($uw -ge 40 -and $uh -ge 30) {
                            $items = [FrameMuseUia]::InspectElements($uiaHwnd, $ur.Left, $ur.Top, $uw, $uh, $maxNodes, 320)
                            foreach ($it in $items) {
                                $nx = $it.normX
                                $ny = $it.normY
                                $nw = $it.normW
                                $nh = $it.normH
                                if ($projToScreen) {
                                    $nx = [Math]::Max(0.0, [Math]::Min(1.0, ($ur.Left + $it.normX * $uw) / [double]$sw))
                                    $ny = [Math]::Max(0.0, [Math]::Min(1.0, ($ur.Top + $it.normY * $uh) / [double]$sh))
                                    $nw = [Math]::Max(0.005, [Math]::Min(1.0 - $nx, ($it.normW * $uw) / [double]$sw))
                                    $nh = [Math]::Max(0.005, [Math]::Min(1.0 - $ny, ($it.normH * $uh) / [double]$sh))
                                }
                                $uiArr += @{
                                    id = $it.id
                                    name = $it.name
                                    controlType = $it.controlType
                                    automationId = $it.automationId
                                    normX = [Math]::Round($nx, 4)
                                    normY = [Math]::Round($ny, 4)
                                    normW = [Math]::Round($nw, 4)
                                    normH = [Math]::Round($nh, 4)
                                    isEnabled = $it.isEnabled
                                    value = $it.value
                                    hasKeyboardFocus = $it.hasKeyboardFocus
                                }
                            }
                        }
                    }
                }

                $swClock.Stop()
                Write-JsonLine @{
                    id = $id
                    ok = ($jpegB64.Length -gt 0)
                    data = @{
                        jpegBase64 = $jpegB64
                        capturedFullScreen = $capturedFullScreen
                        foreground = $fgObj
                        cursor = $cursorObj
                        popups = $popupArr
                        uiElements = $uiArr
                        openWindows = $winArr
                        captureMs = [int]$swClock.ElapsedMilliseconds
                    }
                }
            }
            default {
                Write-JsonLine @{ id = $id; ok = $false; error = "Unknown cmd: $cmd" }
            }
        }
    } catch {
        $errId = if ($req -and $req.id) { $req.id } else { 0 }
        Write-JsonLine @{ id = $errId; ok = $false; error = $_.Exception.Message }
    }
}
`;

const VK_MAP: Record<string, number> = {
  Backspace: 0x08,
  Tab: 0x09,
  Enter: 0x0d,
  Shift: 0x10,
  Control: 0x11,
  Alt: 0x12,
  Pause: 0x13,
  CapsLock: 0x14,
  Escape: 0x1b,
  ' ': 0x20,
  Space: 0x20,
  PageUp: 0x21,
  PageDown: 0x22,
  End: 0x23,
  Home: 0x24,
  ArrowLeft: 0x25,
  ArrowUp: 0x26,
  ArrowRight: 0x27,
  ArrowDown: 0x28,
  Insert: 0x2d,
  Delete: 0x2e,
  F1: 0x70,
  F2: 0x71,
  F3: 0x72,
  F4: 0x73,
  F5: 0x74,
  F6: 0x75,
  F7: 0x76,
  F8: 0x77,
  F9: 0x78,
  F10: 0x79,
  F11: 0x7a,
  F12: 0x7b,
};

function domKeyToWindowsVk(key?: string, code?: string): number | null {
  if (key && VK_MAP[key] !== undefined) {
    return VK_MAP[key];
  }
  if (key && key.length === 1) {
    const upper = key.toUpperCase().charCodeAt(0);
    if ((upper >= 0x30 && upper <= 0x39) || (upper >= 0x41 && upper <= 0x5a)) {
      return upper;
    }
  }
  if (code) {
    const letter = /^Key([A-Z])$/.exec(code);
    if (letter) {
      return letter[1].charCodeAt(0);
    }
    const digit = /^Digit([0-9])$/.exec(code);
    if (digit) {
      return digit[1].charCodeAt(0);
    }
    if (VK_MAP[code] !== undefined) {
      return VK_MAP[code];
    }
  }
  return null;
}

export function splitCommandArgs(rawArgs?: string): string[] {
  if (!rawArgs || !rawArgs.trim()) {
    return [];
  }
  const result: string[] = [];
  const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null = regex.exec(rawArgs);
  while (match !== null) {
    result.push(match[1] ?? match[2] ?? match[3]);
    match = regex.exec(rawArgs);
  }
  return result;
}

/**
 * Extracts the decimal HWND from an Electron desktopCapturer source id on Windows
 * (e.g. `window:132456:0` -> `132456`).
 */
export function extractHwndFromSourceId(sourceId: string): string | null {
  const match = /^window:(\d+):\d+$/i.exec(sourceId);
  return match ? match[1] : null;
}

class Win32BridgeClient {
  private proc: ChildProcess | null = null;
  private readyPromise: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<
    number,
    { resolve: (res: Win32CommandResponse) => void; reject: (err: Error) => void; timer: NodeJS.Timeout }
  >();

  private ensureBridgeScriptFile(): string {
    const scriptHash = createHash('sha256')
      .update(WIN32_BRIDGE_SCRIPT)
      .digest('hex')
      .slice(0, 12);
    const content = `\uFEFF${WIN32_BRIDGE_SCRIPT}`;
    const primaryPath = path.join(os.tmpdir(), `framemuse-win32-bridge-${scriptHash}.ps1`);
    try {
      if (!existsSync(primaryPath)) {
        writeFileSync(primaryPath, content, { encoding: 'utf8' });
      }
      return primaryPath;
    } catch {
      const fallbackPath = path.join(
        os.tmpdir(),
        `framemuse-win32-bridge-${scriptHash}-${process.pid}.ps1`
      );
      writeFileSync(fallbackPath, content, { encoding: 'utf8' });
      return fallbackPath;
    }
  }

  private start(): Promise<void> {
    if (this.readyPromise) {
      return this.readyPromise;
    }
    this.readyPromise = new Promise<void>((resolve, reject) => {
      let scriptPath: string;
      try {
        scriptPath = this.ensureBridgeScriptFile();
      } catch (err) {
        this.readyPromise = null;
        reject(
          new Error(
            `Gagal menyiapkan skrip Win32 bridge: ${err instanceof Error ? err.message : String(err)}`
          )
        );
        return;
      }

      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        }
      );
      this.proc = proc;

      let isReady = false;
      let settled = false;
      let stderrBuf = '';

      const failStart = (err: Error) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(readyTimeout);
        this.proc = null;
        this.readyPromise = null;
        reject(err);
      };

      const readyTimeout = setTimeout(() => {
        if (!isReady) {
          this.dispose();
          const detail = stderrBuf.trim() ? ` (${stderrBuf.trim().slice(0, 300)})` : '';
          failStart(new Error(`Win32 bridge timeout saat inisialisasi.${detail}`));
        }
      }, 20000);

      proc.stderr?.on('data', (chunk: Buffer | string) => {
        stderrBuf = `${stderrBuf}${chunk.toString()}`.slice(-2000);
      });

      proc.once('error', (err) => {
        for (const [, waiter] of this.pending) {
          clearTimeout(waiter.timer);
          waiter.reject(err);
        }
        this.pending.clear();
        failStart(new Error(`Gagal menjalankan PowerShell Win32 bridge: ${err.message}`));
      });

      const rl = readline.createInterface({ input: proc.stdout! });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return;
        }
        try {
          const msg = JSON.parse(trimmed) as { ready?: boolean } & Win32CommandResponse;
          if (msg.ready && !isReady) {
            isReady = true;
            settled = true;
            clearTimeout(readyTimeout);
            resolve();
            return;
          }
          const waiter = this.pending.get(msg.id);
          if (waiter) {
            clearTimeout(waiter.timer);
            this.pending.delete(msg.id);
            waiter.resolve(msg);
          }
        } catch {
          // Ignore non-JSON diagnostic lines.
        }
      });

      proc.once('exit', (code) => {
        clearTimeout(readyTimeout);
        for (const [, waiter] of this.pending) {
          clearTimeout(waiter.timer);
          waiter.reject(new Error('Win32 bridge berhenti.'));
        }
        this.pending.clear();
        this.proc = null;
        this.readyPromise = null;
        if (!isReady) {
          const detail = stderrBuf.trim() ? `: ${stderrBuf.trim().slice(0, 300)}` : ` (exit ${code ?? 'unknown'})`;
          failStart(new Error(`Gagal memulai Win32 bridge PowerShell${detail}`));
        }
      });
    });
    return this.readyPromise;
  }

  async send(cmd: string, params: Record<string, unknown> = {}, timeoutMs = 8000): Promise<Win32CommandResponse> {
    await this.start();
    if (!this.proc || !this.proc.stdin || this.proc.killed) {
      throw new Error('Win32 bridge tidak aktif.');
    }
    const id = this.nextId++;
    const payload: Win32CommandRequest = { id, cmd, ...params };
    return new Promise<Win32CommandResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timeout menjalankan perintah Win32: ${cmd}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin!.write(`${JSON.stringify(payload)}\n`);
    });
  }

  dispose(): void {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.kill();
      } catch {
        // Ignore shutdown errors.
      }
    }
    this.proc = null;
    this.readyPromise = null;
  }
}

export class DesktopController {
  private readonly win32 = process.platform === 'win32' ? new Win32BridgeClient() : null;
  private readonly originalBoundsByHwnd = new Map<string, WindowBounds>();
  private readonly dockedHwnds = new Set<string>();
  private readonly getMainWindow: () => BrowserWindow | null;

  constructor(getMainWindow: () => BrowserWindow | null) {
    this.getMainWindow = getMainWindow;
  }

  private getMainWindowHwndDecimal(): string | undefined {
    if (process.platform !== 'win32') {
      return undefined;
    }
    const win = this.getMainWindow();
    if (!win || win.isDestroyed()) {
      return undefined;
    }
    try {
      const buf = win.getNativeWindowHandle();
      if (buf.length >= 8) {
        return buf.readBigUInt64LE(0).toString();
      }
      if (buf.length >= 4) {
        return buf.readUInt32LE(0).toString();
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  async pickLocalExecutable(): Promise<{
    ok: boolean;
    canceled?: boolean;
    path?: string;
    name?: string;
  }> {
    const win = this.getMainWindow();
    const filters =
      process.platform === 'win32'
        ? [
            { name: 'Aplikasi Windows', extensions: ['exe', 'lnk', 'bat', 'cmd', 'msi'] },
            { name: 'Semua Berkas', extensions: ['*'] },
          ]
        : process.platform === 'darwin'
        ? [
            { name: 'Aplikasi macOS', extensions: ['app'] },
            { name: 'Semua Berkas', extensions: ['*'] },
          ]
        : [{ name: 'Semua Berkas', extensions: ['*'] }];

    const picked = await dialog.showOpenDialog(win ?? (undefined as unknown as BrowserWindow), {
      title: 'Pilih Aplikasi Desktop / Lokal',
      properties:
        process.platform === 'darwin' ? ['openFile', 'openDirectory'] : ['openFile'],
      filters,
    });
    if (picked.canceled || picked.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    const chosenPath = picked.filePaths[0];
    const base = path.basename(chosenPath, path.extname(chosenPath));
    return { ok: true, path: chosenPath, name: base };
  }

  async listWindows(options?: { includeThumbnails?: boolean }): Promise<DesktopWindowInfo[]> {
    const includeThumbs = options?.includeThumbnails !== false;
    const sources = await desktopCapturer
      .getSources({
        types: ['window'],
        thumbnailSize: includeThumbs ? { width: 320, height: 190 } : { width: 0, height: 0 },
        fetchWindowIcons: true,
      })
      .catch(() => []);

    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('listWindows', { excludePid: process.pid });
        const osWindows = (res.ok && Array.isArray(res.data) ? res.data : []) as RawOsWindow[];

        const sourceByHwnd = new Map<string, Electron.DesktopCapturerSource>();
        const sourceByTitle = new Map<string, Electron.DesktopCapturerSource>();
        for (const src of sources) {
          const hwnd = extractHwndFromSourceId(src.id);
          if (hwnd) {
            sourceByHwnd.set(hwnd, src);
          }
          if (src.name) {
            sourceByTitle.set(src.name.toLowerCase(), src);
          }
        }

        const merged: DesktopWindowInfo[] = osWindows.map((win) => {
          const matchedSource =
            sourceByHwnd.get(win.hwnd) ?? sourceByTitle.get(win.title.toLowerCase());
          return {
            id: matchedSource?.id ?? `window:${win.hwnd}:0`,
            hwnd: win.hwnd,
            pid: win.pid,
            title: win.title,
            processName: win.processName,
            executablePath: win.executablePath || undefined,
            sourceId: matchedSource?.id ?? `window:${win.hwnd}:0`,
            thumbnailDataUrl:
              includeThumbs && matchedSource && !matchedSource.thumbnail.isEmpty()
                ? matchedSource.thumbnail.toDataURL()
                : undefined,
            appIconDataUrl:
              matchedSource?.appIcon && !matchedSource.appIcon.isEmpty()
                ? matchedSource.appIcon.toDataURL()
                : undefined,
            bounds: win.bounds,
            isMinimized: win.isMinimized,
            isMaximized: win.isMaximized,
          };
        });

        // Include any desktopCapturer windows that Win32 EnumWindows skipped (e.g. UWP)
        const seenHwnds = new Set(merged.map((m) => m.hwnd));
        for (const src of sources) {
          const hwnd = extractHwndFromSourceId(src.id) ?? src.id;
          if (seenHwnds.has(hwnd) || src.name.toLowerCase().includes('framemuse')) {
            continue;
          }
          merged.push({
            id: src.id,
            hwnd,
            pid: 0,
            title: src.name,
            processName: src.name,
            sourceId: src.id,
            thumbnailDataUrl:
              includeThumbs && !src.thumbnail.isEmpty() ? src.thumbnail.toDataURL() : undefined,
            appIconDataUrl:
              src.appIcon && !src.appIcon.isEmpty() ? src.appIcon.toDataURL() : undefined,
          });
        }
        return merged;
      } catch (error) {
        console.error('[frameMuse:desktop] Win32 listWindows fallback:', error);
      }
    }

    // Linux & macOS cross-platform fallback using desktopCapturer sources
    return sources
      .filter((src) => !src.name.toLowerCase().includes('framemuse'))
      .map((src) => ({
        id: src.id,
        hwnd: extractHwndFromSourceId(src.id) ?? src.id,
        pid: 0,
        title: src.name,
        processName: src.name,
        sourceId: src.id,
        thumbnailDataUrl:
          includeThumbs && !src.thumbnail.isEmpty() ? src.thumbnail.toDataURL() : undefined,
        appIconDataUrl:
          src.appIcon && !src.appIcon.isEmpty() ? src.appIcon.toDataURL() : undefined,
      }));
  }

  async launchExecutable(params: {
    executablePath: string;
    args?: string;
    workingDir?: string;
  }): Promise<{ ok: boolean; pid?: number; error?: string }> {
    const cleanPath = params.executablePath.trim().replace(/^"(.*)"$/, '$1');
    if (!cleanPath) {
      return { ok: false, error: 'Path aplikasi tidak boleh kosong.' };
    }
    if (!existsSync(cleanPath)) {
      return {
        ok: false,
        error: `Berkas aplikasi tidak ditemukan di perangkat ini: ${cleanPath}`,
      };
    }

    const ext = path.extname(cleanPath).toLowerCase();
    const argList = splitCommandArgs(params.args);
    const cwd =
      params.workingDir && existsSync(params.workingDir)
        ? params.workingDir
        : path.dirname(cleanPath);

    try {
      // Windows shortcuts (.lnk) or macOS .app bundles launch best via shell/open
      if (ext === '.lnk' || (process.platform === 'darwin' && ext === '.app')) {
        if (process.platform === 'darwin' && ext === '.app') {
          const child = spawn('open', ['-a', cleanPath, ...argList], {
            detached: true,
            stdio: 'ignore',
          });
          child.unref();
          return { ok: true, pid: child.pid };
        }
        const err = await shell.openPath(cleanPath);
        return err ? { ok: false, error: err } : { ok: true };
      }

      const child = spawn(cleanPath, argList, {
        cwd,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      return { ok: true, pid: child.pid };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal menjalankan aplikasi lokal.',
      };
    }
  }

  async controlWindow(
    hwnd: string,
    action: DesktopWindowAction,
    windowTitle?: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('windowAction', { hwnd, action });
        if (action === 'close' || action === 'kill') {
          this.dockedHwnds.delete(hwnd);
          this.originalBoundsByHwnd.delete(hwnd);
        }
        return { ok: res.ok, error: res.error };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Gagal mengontrol jendela.' };
      }
    }

    if (process.platform === 'linux') {
      try {
        if (action === 'focus' || action === 'restore') {
          await execFileAsync('wmctrl', ['-i', '-a', hwnd]).catch(async () => {
            if (windowTitle) await execFileAsync('wmctrl', ['-a', windowTitle]);
          });
        } else if (action === 'close') {
          await execFileAsync('wmctrl', ['-i', '-c', hwnd]);
        } else if (action === 'maximize') {
          await execFileAsync('wmctrl', ['-i', '-r', hwnd, '-b', 'add,maximized_vert,maximized_horz']);
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Kontrol jendela Linux memerlukan utilitas wmctrl/xdotool.' };
      }
    }

    if (process.platform === 'darwin' && windowTitle) {
      try {
        if (action === 'focus') {
          await execFileAsync('osascript', [
            '-e',
            `tell application "${windowTitle.replace(/"/g, '')}" to activate`,
          ]);
          return { ok: true };
        }
      } catch {
        return { ok: false, error: 'Gagal memfokuskan aplikasi di macOS.' };
      }
    }

    return { ok: false, error: 'Aksi jendela tidak didukung pada platform ini.' };
  }

  async dockWindow(hwnd: string, bounds: WindowBounds): Promise<{ ok: boolean; error?: string }> {
    if (process.platform !== 'win32' || !this.win32) {
      return {
        ok: false,
        error: 'Mode Dock Native saat ini didukung penuh di Windows; gunakan Mode Frame Interaktif.',
      };
    }
    try {
      if (!this.originalBoundsByHwnd.has(hwnd)) {
        const list = await this.listWindows({ includeThumbnails: false });
        const found = list.find((w) => w.hwnd === hwnd);
        if (found?.bounds) {
          this.originalBoundsByHwnd.set(hwnd, found.bounds);
        }
      }
      const res = await this.win32.send('positionWindow', {
        hwnd,
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.max(120, Math.round(bounds.width)),
        height: Math.max(80, Math.round(bounds.height)),
        topmost: true,
        noActivate: true,
      });
      if (res.ok) {
        this.dockedHwnds.add(hwnd);
      }
      return { ok: res.ok, error: res.error };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Gagal dock jendela.' };
    }
  }

  async undockWindow(hwnd: string): Promise<void> {
    if (process.platform !== 'win32' || !this.win32) {
      return;
    }
    const orig = this.originalBoundsByHwnd.get(hwnd);
    this.dockedHwnds.delete(hwnd);
    this.originalBoundsByHwnd.delete(hwnd);
    try {
      await this.win32.send('undockWindow', {
        hwnd,
        hasOriginal: Boolean(orig),
        x: orig?.x ?? 0,
        y: orig?.y ?? 0,
        width: orig?.width ?? 0,
        height: orig?.height ?? 0,
      });
    } catch {
      // Ignore if window already closed.
    }
  }

  async undockAll(): Promise<void> {
    const hwnds = Array.from(this.dockedHwnds);
    for (const hwnd of hwnds) {
      await this.undockWindow(hwnd);
    }
  }

  async dispatchInput(
    hwnd: string,
    input: DesktopAppInputEvent,
    keepHostVisible = true
  ): Promise<{ ok: boolean; error?: string }> {
    if (process.platform !== 'win32' || !this.win32) {
      return { ok: false, error: 'Penerusan input OS penuh tersedia pada Windows desktop.' };
    }

    const restoreHostHwnd = keepHostVisible ? this.getMainWindowHwndDecimal() : undefined;

    try {
      if (input.kind === 'mouse' && input.action === 'drag') {
        const res = await this.win32.send('sendDrag', {
          hwnd,
          fromNormX: input.normX ?? 0.5,
          fromNormY: input.normY ?? 0.5,
          toNormX: input.toNormX ?? input.normX ?? 0.5,
          toNormY: input.toNormY ?? input.normY ?? 0.5,
          button: input.button ?? 'left',
          steps: input.steps ?? 10,
          backgroundMode: Boolean(input.backgroundMode),
          restoreHostHwnd: restoreHostHwnd ?? '',
        });
        return { ok: res.ok, error: res.error };
      }

      if (input.kind === 'mouse' || input.kind === 'wheel') {
        const res = await this.win32.send('sendMouse', {
          hwnd,
          action: input.kind === 'wheel' ? 'wheel' : input.action ?? 'click',
          normX: input.normX ?? 0.5,
          normY: input.normY ?? 0.5,
          button: input.button ?? 'left',
          deltaY: input.deltaY ?? 0,
          backgroundMode: Boolean(input.backgroundMode),
          restoreHostHwnd: restoreHostHwnd ?? '',
        });
        return { ok: res.ok, error: res.error };
      }

      if (input.kind === 'text' && input.text) {
        const res = await this.win32.send('sendText', {
          hwnd,
          text: input.text,
          restoreHostHwnd: restoreHostHwnd ?? '',
        });
        return { ok: res.ok, error: res.error };
      }

      if (input.kind === 'key') {
        const hasModifiers = Boolean(input.ctrl || input.alt || input.meta);
        // Printable single character without Ctrl/Alt/Meta -> Unicode SendInput for exact layout/case
        if (!hasModifiers && input.key && input.key.length === 1 && input.key !== ' ') {
          const res = await this.win32.send('sendText', {
            hwnd,
            text: input.key,
            restoreHostHwnd: restoreHostHwnd ?? '',
          });
          return { ok: res.ok, error: res.error };
        }
        const vk = domKeyToWindowsVk(input.key, input.code);
        if (vk !== null) {
          const res = await this.win32.send('sendKey', {
            hwnd,
            vk,
            ctrl: Boolean(input.ctrl),
            alt: Boolean(input.alt),
            shift: Boolean(input.shift),
            meta: Boolean(input.meta),
            restoreHostHwnd: restoreHostHwnd ?? '',
          });
          return { ok: res.ok, error: res.error };
        }
      }

      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mengirim input ke aplikasi.',
      };
    }
  }

  async captureWindowPngBase64(hwnd: string, maxWidth = 1280): Promise<string | null> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('capturePng', { hwnd, maxWidth }, 4000);
        if (res.ok && typeof res.data === 'string' && res.data.length > 0) {
          return res.data;
        }
      } catch {
        // Fall through to desktopCapturer thumbnail fallback.
      }
    }

    try {
      const sources = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width: maxWidth, height: Math.round((maxWidth * 9) / 16) },
      });
      const target = sources.find(
        (s) => extractHwndFromSourceId(s.id) === hwnd || s.id === hwnd
      );
      if (target && !target.thumbnail.isEmpty()) {
        return target.thumbnail.toPNG().toString('base64');
      }
    } catch {
      // Ignore capture errors.
    }
    return null;
  }

  async inspectUiElements(hwnd: string, maxNodes = 110): Promise<DesktopUiElementInfo[]> {
    if (process.platform !== 'win32' || !this.win32 || !hwnd) {
      return [];
    }
    try {
      const res = await this.win32.send('inspectUiElements', { hwnd, maxNodes }, 3000);
      if (res.ok && Array.isArray(res.data)) {
        return res.data as DesktopUiElementInfo[];
      }
    } catch {
      // Non-fatal fallback: direct visual click/drag/keyboard always continues working.
    }
    return [];
  }

  async dispatchScreenInput(input: DesktopAppInputEvent): Promise<{ ok: boolean; error?: string }> {
    if (process.platform !== 'win32' || !this.win32) {
      return { ok: false, error: 'Kontrol kursor layar penuh tersedia pada Windows desktop.' };
    }
    try {
      if (input.kind === 'mouse' && input.action === 'drag') {
        const res = await this.win32.send('sendScreenDrag', {
          fromNormX: input.normX ?? 0.5,
          fromNormY: input.normY ?? 0.5,
          toNormX: input.toNormX ?? input.normX ?? 0.5,
          toNormY: input.toNormY ?? input.normY ?? 0.5,
          button: input.button ?? 'left',
          steps: input.steps ?? 12,
        });
        return { ok: res.ok, error: res.error };
      }
      if (input.kind === 'mouse' || input.kind === 'wheel') {
        const res = await this.win32.send('sendScreenMouse', {
          action: input.kind === 'wheel' ? 'wheel' : input.action ?? 'click',
          normX: input.normX ?? 0.5,
          normY: input.normY ?? 0.5,
          button: input.button ?? 'left',
          deltaY: input.deltaY ?? 0,
        });
        return { ok: res.ok, error: res.error };
      }
      if (input.kind === 'text' && input.text) {
        const res = await this.win32.send('sendGlobalText', { text: input.text });
        return { ok: res.ok, error: res.error };
      }
      if (input.kind === 'key') {
        const hasModifiers = Boolean(input.ctrl || input.alt || input.meta);
        if (!hasModifiers && input.key && input.key.length === 1 && input.key !== ' ') {
          const res = await this.win32.send('sendGlobalText', { text: input.key });
          return { ok: res.ok, error: res.error };
        }
        const vk = domKeyToWindowsVk(input.key, input.code);
        if (vk !== null) {
          const res = await this.win32.send('sendGlobalKey', {
            vk,
            ctrl: Boolean(input.ctrl),
            alt: Boolean(input.alt),
            shift: Boolean(input.shift),
            meta: Boolean(input.meta),
          });
          return { ok: res.ok, error: res.error };
        }
      }
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mengirim input layar penuh.',
      };
    }
  }

  async captureScreenPngBase64(maxWidth = 1280): Promise<string | null> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('captureScreenPng', { maxWidth }, 4500);
        if (res.ok && typeof res.data === 'string' && res.data.length > 0) {
          return res.data;
        }
      } catch {
        // Fall through to desktopCapturer screen fallback.
      }
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: maxWidth, height: Math.round((maxWidth * 9) / 16) },
      });
      const primary = sources[0];
      if (primary && !primary.thumbnail.isEmpty()) {
        return primary.thumbnail.toPNG().toString('base64');
      }
    } catch {
      // Ignore screen capture errors.
    }
    return null;
  }

  async launchAppSmart(
    target: string,
    args?: string
  ): Promise<{ ok: boolean; pid?: number; resolved?: string; error?: string }> {
    const clean = target.trim().replace(/^"(.*)"$/, '$1');
    if (!clean) {
      return { ok: false, error: 'Nama atau path aplikasi tidak boleh kosong.' };
    }
    if (existsSync(clean)) {
      const direct = await this.launchExecutable({ executablePath: clean, args });
      return { ...direct, resolved: clean };
    }
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('launchSmartApp', { target: clean, args: args ?? '' }, 10000);
        if (res.ok) {
          const data = (res.data ?? {}) as { pid?: number; resolved?: string };
          return { ok: true, pid: data.pid, resolved: data.resolved ?? clean };
        }
        return { ok: false, error: res.error ?? `Gagal membuka aplikasi "${clean}".` };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : `Gagal membuka aplikasi "${clean}".`,
        };
      }
    }
    return {
      ok: false,
      error: `Aplikasi "${clean}" tidak ditemukan pada platform ini.`,
    };
  }

  async getForegroundWindow(): Promise<{
    hwnd: string;
    pid: number;
    title: string;
    processName: string;
    bounds: WindowBounds;
    screenWidth: number;
    screenHeight: number;
  } | null> {
    if (process.platform !== 'win32' || !this.win32) {
      return null;
    }
    try {
      const res = await this.win32.send('getForegroundWindow', {}, 2500);
      if (res.ok && res.data && typeof res.data === 'object') {
        const d = res.data as {
          hwnd?: string;
          pid?: number;
          title?: string;
          processName?: string;
          bounds?: WindowBounds;
          screenWidth?: number;
          screenHeight?: number;
        };
        if (d.hwnd && d.bounds) {
          return {
            hwnd: String(d.hwnd),
            pid: Number(d.pid ?? 0),
            title: String(d.title ?? ''),
            processName: String(d.processName ?? ''),
            bounds: d.bounds,
            screenWidth: Math.max(1, Number(d.screenWidth ?? 1920)),
            screenHeight: Math.max(1, Number(d.screenHeight ?? 1080)),
          };
        }
      }
    } catch {
      // Ignore foreground query errors.
    }
    return null;
  }

  async getCursorState(): Promise<DesktopCursorState | null> {
    // Fast Electron native path first (instant, zero IPC overhead)
    try {
      const pt = screen.getCursorScreenPoint();
      const primary = screen.getPrimaryDisplay();
      const sw = Math.max(1, primary?.bounds?.width || 1920);
      const sh = Math.max(1, primary?.bounds?.height || 1080);
      if (Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
        return {
          x: Math.round(pt.x),
          y: Math.round(pt.y),
          normX: Math.round(Math.max(0, Math.min(1000, (pt.x / sw) * 1000))),
          normY: Math.round(Math.max(0, Math.min(1000, (pt.y / sh) * 1000))),
          screenWidth: sw,
          screenHeight: sh,
        };
      }
    } catch {
      // Fall back to Win32 bridge
    }
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('getCursorState', {}, 1500);
        if (res.ok && res.data && typeof res.data === 'object') {
          const d = res.data as Partial<DesktopCursorState>;
          return {
            x: Number(d.x ?? 0),
            y: Number(d.y ?? 0),
            normX: Number(d.normX ?? 0),
            normY: Number(d.normY ?? 0),
            screenWidth: Math.max(1, Number(d.screenWidth ?? 1920)),
            screenHeight: Math.max(1, Number(d.screenHeight ?? 1080)),
          };
        }
      } catch {
        // Ignore cursor state errors
      }
    }
    return null;
  }

  async captureWindowJpegBase64(hwnd: string, maxWidth = 1024, quality = 70): Promise<string | null> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('captureJpeg', { hwnd, maxWidth, quality }, 3500);
        if (res.ok && typeof res.data === 'string' && res.data.length > 0) {
          return res.data;
        }
      } catch {
        // Fall through to Electron native JPEG fallback
      }
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['window'],
        thumbnailSize: { width: maxWidth, height: Math.round((maxWidth * 9) / 16) },
      });
      const target = sources.find(
        (s) => extractHwndFromSourceId(s.id) === hwnd || s.id === hwnd
      );
      if (target && !target.thumbnail.isEmpty()) {
        return target.thumbnail.toJPEG(quality).toString('base64');
      }
    } catch {
      // Ignore capture errors
    }
    return null;
  }

  async captureScreenJpegBase64(maxWidth = 1024, quality = 70): Promise<string | null> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('captureScreenJpeg', { maxWidth, quality }, 3500);
        if (res.ok && typeof res.data === 'string' && res.data.length > 0) {
          return res.data;
        }
      } catch {
        // Fall through to Electron native JPEG fallback
      }
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: maxWidth, height: Math.round((maxWidth * 9) / 16) },
      });
      const primary = sources[0];
      if (primary && !primary.thumbnail.isEmpty()) {
        return primary.thumbnail.toJPEG(quality).toString('base64');
      }
    } catch {
      // Ignore screen capture errors
    }
    return null;
  }

  async observeDesktopFast(options?: {
    targetHwnd?: string;
    maxWidth?: number;
    quality?: number;
    maxNodes?: number;
  }): Promise<{
    jpegBase64: string;
    capturedFullScreen: boolean;
    foreground: {
      hwnd: string;
      pid: number;
      title: string;
      processName: string;
      bounds: WindowBounds;
      screenWidth: number;
      screenHeight: number;
    } | null;
    cursor: DesktopCursorState | null;
    popups: DesktopPopupNotice[];
    uiElements: DesktopUiElementInfo[];
    openWindows: DesktopWindowInfo[];
    captureMs: number;
  } | null> {
    const started = Date.now();
    const maxWidth = options?.maxWidth ?? 1024;
    const quality = options?.quality ?? 70;
    const maxNodes = options?.maxNodes ?? 75;

    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send(
          'observeDesktopFast',
          {
            targetHwnd: options?.targetHwnd ?? '',
            excludePid: process.pid,
            maxWidth,
            quality,
            maxNodes,
          },
          4500
        );
        if (res.ok && res.data && typeof res.data === 'object') {
          const d = res.data as {
            jpegBase64?: string;
            capturedFullScreen?: boolean;
            foreground?: {
              hwnd?: string;
              pid?: number;
              title?: string;
              processName?: string;
              bounds?: WindowBounds;
              screenWidth?: number;
              screenHeight?: number;
            } | null;
            cursor?: DesktopCursorState | null;
            popups?: Array<Partial<DesktopPopupNotice>>;
            uiElements?: DesktopUiElementInfo[];
            openWindows?: RawOsWindow[];
            captureMs?: number;
          };

          const jpegBase64 = typeof d.jpegBase64 === 'string' ? d.jpegBase64 : '';
          if (!jpegBase64) {
            return null;
          }

          const foreground =
            d.foreground && d.foreground.hwnd && d.foreground.bounds
              ? {
                  hwnd: String(d.foreground.hwnd),
                  pid: Number(d.foreground.pid ?? 0),
                  title: String(d.foreground.title ?? ''),
                  processName: String(d.foreground.processName ?? ''),
                  bounds: d.foreground.bounds,
                  screenWidth: Math.max(1, Number(d.foreground.screenWidth ?? 1920)),
                  screenHeight: Math.max(1, Number(d.foreground.screenHeight ?? 1080)),
                }
              : null;

          // Normalize popup button IDs uniquely across all detected popups (popup-1, popup-2, ...)
          let popupBtnCounter = 1;
          const popups: DesktopPopupNotice[] = Array.isArray(d.popups)
            ? d.popups
                .filter((p): p is Partial<DesktopPopupNotice> => Boolean(p && p.hwnd))
                .map((p) => {
                  const buttons: DesktopUiElementInfo[] = Array.isArray(p.buttons)
                    ? p.buttons.map((b) => ({
                        id: `popup-${popupBtnCounter++}`,
                        name: String(b.name ?? ''),
                        controlType: String(b.controlType ?? 'Button'),
                        automationId: b.automationId ? String(b.automationId) : undefined,
                        normX: Number(b.normX ?? 0.5),
                        normY: Number(b.normY ?? 0.5),
                        normW: Number(b.normW ?? 0.06),
                        normH: Number(b.normH ?? 0.04),
                        isEnabled: b.isEnabled !== false,
                        value: b.value ? String(b.value) : undefined,
                        hasKeyboardFocus: Boolean(b.hasKeyboardFocus),
                      }))
                    : [];
                  return {
                    hwnd: String(p.hwnd),
                    title: String(p.title ?? 'Popup Windows'),
                    processName: String(p.processName ?? ''),
                    kind:
                      p.kind === 'toast_notification' || p.kind === 'popup_window'
                        ? p.kind
                        : 'modal_dialog',
                    messageText: String(p.messageText ?? ''),
                    bounds: p.bounds ?? { x: 0, y: 0, width: 0, height: 0 },
                    buttons,
                  };
                })
            : [];

          const uiElements = Array.isArray(d.uiElements) ? d.uiElements : [];
          const openWindows: DesktopWindowInfo[] = Array.isArray(d.openWindows)
            ? d.openWindows.map((win) => ({
                id: `window:${win.hwnd}:0`,
                hwnd: String(win.hwnd),
                pid: Number(win.pid ?? 0),
                title: String(win.title ?? ''),
                processName: String(win.processName ?? ''),
                executablePath: win.executablePath || undefined,
                sourceId: `window:${win.hwnd}:0`,
                bounds: win.bounds,
                isMinimized: Boolean(win.isMinimized),
                isMaximized: Boolean(win.isMaximized),
              }))
            : [];

          // Enrich cursor with hovered element using UIA & popup button bounding boxes (zero extra OS calls!)
          let cursor: DesktopCursorState | null = d.cursor
            ? {
                x: Number(d.cursor.x ?? 0),
                y: Number(d.cursor.y ?? 0),
                normX: Number(d.cursor.normX ?? 0),
                normY: Number(d.cursor.normY ?? 0),
                screenWidth: Math.max(1, Number(d.cursor.screenWidth ?? 1920)),
                screenHeight: Math.max(1, Number(d.cursor.screenHeight ?? 1080)),
              }
            : null;

          if (cursor) {
            const cx = cursor.normX / 1000;
            const cy = cursor.normY / 1000;
            const candidates: DesktopUiElementInfo[] = [
              ...popups.flatMap((p) => p.buttons),
              ...(d.capturedFullScreen ? uiElements : []),
            ];
            let best: { el: DesktopUiElementInfo; area: number } | null = null;
            for (const el of candidates) {
              const pad = 0.004;
              if (
                cx >= el.normX - pad &&
                cx <= el.normX + Math.max(0.012, el.normW) + pad &&
                cy >= el.normY - pad &&
                cy <= el.normY + Math.max(0.012, el.normH) + pad
              ) {
                const area = el.normW * el.normH;
                if (!best || area < best.area) {
                  best = { el, area };
                }
              }
            }
            if (best) {
              cursor.hoveredElement = `[${best.el.id}] ${best.el.controlType} "${best.el.name}"`;
            }
          }

          return {
            jpegBase64,
            capturedFullScreen: d.capturedFullScreen !== false,
            foreground,
            cursor,
            popups,
            uiElements,
            openWindows,
            captureMs: Math.max(1, Number(d.captureMs ?? Date.now() - started)),
          };
        }
      } catch {
        // Fall through to cross-platform fallback below
      }
    }

    // Cross-platform fallback (Linux / macOS / non-Win32)
    const jpegBase64 = options?.targetHwnd
      ? (await this.captureWindowJpegBase64(options.targetHwnd, maxWidth, quality)) ??
        (await this.captureScreenJpegBase64(maxWidth, quality))
      : await this.captureScreenJpegBase64(maxWidth, quality);
    if (!jpegBase64) {
      return null;
    }
    const [cursor, openWindows] = await Promise.all([
      this.getCursorState(),
      this.listWindows({ includeThumbnails: false }).catch(() => []),
    ]);
    return {
      jpegBase64,
      capturedFullScreen: !options?.targetHwnd,
      foreground: null,
      cursor,
      popups: [],
      uiElements: [],
      openWindows,
      captureMs: Math.max(1, Date.now() - started),
    };
  }

  async getClipboardText(): Promise<string> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('getClipboard', {}, 2500);
        if (res.ok && typeof res.data === 'string') {
          return res.data;
        }
      } catch {
        // Fallback below
      }
    }
    try {
      const { clipboard } = await import('electron');
      const txt = await Promise.resolve(clipboard.readText());
      return String(txt || '').slice(0, 4000);
    } catch {
      return '';
    }
  }

  async setClipboardText(text: string): Promise<{ ok: boolean; error?: string }> {
    if (process.platform === 'win32' && this.win32) {
      try {
        const res = await this.win32.send('setClipboard', { text }, 2500);
        if (res.ok) return { ok: true };
      } catch {
        // Fallback below
      }
    }
    try {
      const { clipboard } = await import('electron');
      clipboard.writeText(text);
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal menulis ke clipboard.',
      };
    }
  }

  async runPowerShellCommand(
    command: string,
    timeoutMs = 6000
  ): Promise<{ ok: boolean; stdout: string; stderr: string; exitCode: number }> {
    if (process.platform !== 'win32') {
      return {
        ok: false,
        stdout: '',
        stderr: 'Eksekusi PowerShell Windows hanya tersedia pada sistem operasi Windows.',
        exitCode: 1,
      };
    }
    try {
      const wrapped = `[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false); ${command}`;
      const { stdout, stderr } = await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped],
        {
          timeout: Math.max(1500, Math.min(15000, timeoutMs)),
          maxBuffer: 512 * 1024,
          windowsHide: true,
        }
      );
      return {
        ok: true,
        stdout: String(stdout ?? '').trim().slice(0, 4000),
        stderr: String(stderr ?? '').trim().slice(0, 1000),
        exitCode: 0,
      };
    } catch (error) {
      const err = error as { stdout?: string; stderr?: string; message?: string; code?: number };
      return {
        ok: false,
        stdout: String(err.stdout ?? '').trim().slice(0, 2000),
        stderr: String(err.stderr || err.message || 'Perintah PowerShell gagal.').trim().slice(0, 1000),
        exitCode: typeof err.code === 'number' ? err.code : 1,
      };
    }
  }

  dispose(): void {
    void this.undockAll().catch(() => undefined);
    this.win32?.dispose();
  }
}
