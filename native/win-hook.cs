using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace MeowCursorHook
{
    internal static class Program
    {
        private const int WH_KEYBOARD_LL = 13;
        private const int WH_MOUSE_LL = 14;

        private const int WM_MOUSEMOVE = 0x0200;
        private const int WM_LBUTTONDOWN = 0x0201;
        private const int WM_LBUTTONUP = 0x0202;
        private const int WM_RBUTTONDOWN = 0x0204;
        private const int WM_RBUTTONUP = 0x0205;
        private const int WM_MBUTTONDOWN = 0x0207;
        private const int WM_MBUTTONUP = 0x0208;
        private const int WM_MOUSEWHEEL = 0x020A;
        private const int WM_MOUSEHWHEEL = 0x020E;

        private const int WM_KEYDOWN = 0x0100;
        private const int WM_SYSKEYDOWN = 0x0104;
        private const int WM_QUIT = 0x0012;

        private const int VK_VOLUME_MUTE = 0xAD;
        private const int VK_VOLUME_DOWN = 0xAE;
        private const int VK_VOLUME_UP = 0xAF;

        private const uint SPI_SETCURSORS = 0x0057;
        private const uint OCR_NORMAL = 32512;
        private const uint OCR_IBEAM = 32513;
        private const uint OCR_WAIT = 32514;
        private const uint OCR_CROSS = 32515;
        private const uint OCR_SIZENWSE = 32642;
        private const uint OCR_SIZENESW = 32643;
        private const uint OCR_SIZEWE = 32644;
        private const uint OCR_SIZENS = 32645;
        private const uint OCR_SIZEALL = 32646;
        private const uint OCR_HAND = 32649;
        private const uint OCR_APPSTARTING = 32650;

        private const uint CURSOR_SHOWING = 0x00000001;

        // Z-order / Extended style constants to stay above Taskbar & context menus without stealing focus
        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_SHOWWINDOW = 0x0040;
        private const uint SWP_NOOWNERZORDER = 0x0200;
        private const uint SWP_ASYNCWINDOWPOS = 0x4000;
        private const uint GW_HWNDPREV = 3;

        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_TOPMOST = 0x00000008;
        private const int WS_EX_TRANSPARENT = 0x00000020;
        private const int WS_EX_TOOLWINDOW = 0x00000080;
        private const int WS_EX_LAYERED = 0x00080000;
        private const int WS_EX_NOACTIVATE = 0x08000000;

        // WinEvent hooks for instant reaction when right-click menus or taskbar popups appear
        private const uint EVENT_SYSTEM_FOREGROUND = 0x0003;
        private const uint EVENT_SYSTEM_MENUSTART = 0x0004;
        private const uint EVENT_SYSTEM_MENUPOPUPSTART = 0x0006;
        private const uint EVENT_SYSTEM_MENUPOPUPEND = 0x0007;
        private const uint WINEVENT_OUTOFCONTEXT = 0x0000;
        private const uint WINEVENT_SKIPOWNPROCESS = 0x0002;

        private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

        private delegate IntPtr LowLevelHookProc(int nCode, IntPtr wParam, IntPtr lParam);
        private delegate bool ConsoleCtrlHandlerDelegate(int ctrlType);
        private delegate void WinEventDelegate(
            IntPtr hWinEventHook,
            uint eventType,
            IntPtr hwnd,
            int idObject,
            int idChild,
            uint dwEventThread,
            uint dwmsEventTime);

        [StructLayout(LayoutKind.Sequential)]
        private struct POINT
        {
            public int x;
            public int y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MSLLHOOKSTRUCT
        {
            public POINT pt;
            public uint mouseData;
            public uint flags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct CURSORINFO
        {
            public int cbSize;
            public uint flags;
            public IntPtr hCursor;
            public POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelHookProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll")]
        private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern IntPtr SetWinEventHook(
            uint eventMin,
            uint eventMax,
            IntPtr hmodWinEventProc,
            WinEventDelegate lpfnWinEventProc,
            uint idProcess,
            uint idThread,
            uint dwFlags);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool UnhookWinEvent(IntPtr hWinEventHook);

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        private static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        private static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        private static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        private static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool PostThreadMessage(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr CreateCursor(IntPtr hInst, int xHotSpot, int yHotSpot, int nWidth, int nHeight, byte[] pvANDPlane, byte[] pvXORPlane);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr CopyIcon(IntPtr hIcon);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool DestroyCursor(IntPtr hCursor);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetSystemCursor(IntPtr hcur, uint id);

        [DllImport("user32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SystemParametersInfo(uint uiAction, uint uiParam, IntPtr pvParam, uint fWinIni);

        [DllImport("user32.dll")]
        private static extern IntPtr LoadCursor(IntPtr hInstance, IntPtr lpCursorName);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetCursorInfo(ref CURSORINFO pci);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool SetConsoleCtrlHandler(ConsoleCtrlHandlerDelegate handler, bool add);

        private static IntPtr _mouseHook = IntPtr.Zero;
        private static IntPtr _keyHook = IntPtr.Zero;
        private static IntPtr _winEventHook = IntPtr.Zero;
        private static LowLevelHookProc _mouseProc;
        private static LowLevelHookProc _keyProc;
        private static WinEventDelegate _winEventProc;
        private static ConsoleCtrlHandlerDelegate _ctrlHandler;

        private static uint _mainThreadId;
        private static volatile bool _running = true;
        private static volatile bool _cursorHidden = false;
        private static volatile bool _overlaysActive = true;
        private static readonly object _cursorLock = new object();

        // Registered overlay HWNDs to keep cleanly above Taskbar, Start Menu, and Context Menus
        private static readonly object _overlayLock = new object();
        private static IntPtr[] _overlayHwnds = new IntPtr[0];
        private static IntPtr _grip = IntPtr.Zero;
        private static readonly HashSet<long> _overlayHwndSet = new HashSet<long>();
        private static long _lastLiftTicks = 0;
        private static readonly long _minLiftIntervalTicks = (Stopwatch.Frequency * 20) / 1000; // max 50Hz
        private static volatile IntPtr _shellTrayHwnd = IntPtr.Zero;
        private static RECT _shellTrayRect;
        private static long _lastTrayCheckTicks = 0;
        private static readonly long _trayCheckIntervalTicks = Stopwatch.Frequency * 2; // refresh every 2s

        private static IntPtr _blankCursorTemplate = IntPtr.Zero;
        private static IntPtr _hIBeam = IntPtr.Zero;
        private static IntPtr _hCross = IntPtr.Zero;
        private static IntPtr _hArrow, _hHand, _hWait, _hStarting;
        private static IntPtr[] _hResizeCursors = new IntPtr[0];

        private static readonly ConcurrentQueue<string> _outQueue = new ConcurrentQueue<string>();
        private static readonly AutoResetEvent _outSignal = new AutoResetEvent(false);
        private static readonly AutoResetEvent _liftSignal = new AutoResetEvent(false);

        private static readonly Stopwatch _sw = Stopwatch.StartNew();
        private static long _lastMoveTicks = 0;
        private static string _missedMove; // one that came too soon after the last; if it stays the newest it is told after all
        // ~4ms (~250Hz) for ultra-snappy high-refresh-rate tracking
        private static readonly long _moveIntervalTicks = (Stopwatch.Frequency * 4) / 1000;
        private static long _lastKeyTicks;

        private static void Enqueue(string line)
        {
            if (!_running) return;
            _outQueue.Enqueue(line);
            _outSignal.Set();
        }

        private static void InitDpiAwareness()
        {
            try
            {
                SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
            }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }
        }

        private static void CacheStandardCursors()
        {
            _hIBeam = LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_IBEAM));
            _hCross = LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_CROSS));
            _hArrow = LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_NORMAL));
            _hHand = LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_HAND));
            _hWait = LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_WAIT));
            _hStarting = LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_APPSTARTING));
            _hResizeCursors = new IntPtr[]
            {
                LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_SIZENWSE)),
                LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_SIZENESW)),
                LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_SIZEWE)),
                LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_SIZENS)),
                LoadCursor(IntPtr.Zero, new IntPtr((int)OCR_SIZEALL))
            };
        }

        private static void SetOverlayHwnds(string arg)
        {
            List<IntPtr> list = new List<IntPtr>();
            if (!string.IsNullOrEmpty(arg))
            {
                string[] parts = arg.Split(new char[] { ',', ' ' }, StringSplitOptions.RemoveEmptyEntries);
                for (int i = 0; i < parts.Length; i++)
                {
                    long val;
                    if (long.TryParse(parts[i], out val) && val != 0)
                    {
                        IntPtr h = new IntPtr(val);
                        if (IsWindow(h))
                        {
                            // Guarantee non-activating click-through topmost style so menus never close
                            int ex = GetWindowLong(h, GWL_EXSTYLE);
                            int desired = ex | WS_EX_TOPMOST | WS_EX_TRANSPARENT | WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE;
                            if (desired != ex)
                            {
                                SetWindowLong(h, GWL_EXSTYLE, desired);
                            }
                            list.Add(h);
                        }
                    }
                }
            }

            lock (_overlayLock)
            {
                _overlayHwnds = list.ToArray();
                _overlayHwndSet.Clear();
                for (int i = 0; i < _overlayHwnds.Length; i++)
                {
                    _overlayHwndSet.Add(_overlayHwnds[i].ToInt64());
                }
                if (_grip != IntPtr.Zero) _overlayHwndSet.Add(_grip.ToInt64());
            }
            RequestImmediateLift();
        }

        private static void SetGrip(string arg)
        {
            long val;
            long.TryParse(arg.Trim(), out val);
            lock (_overlayLock)
            {
                if (_grip != IntPtr.Zero) _overlayHwndSet.Remove(_grip.ToInt64());
                _grip = new IntPtr(val);
                if (val != 0) _overlayHwndSet.Add(val);
            }
            RequestImmediateLift();
        }

        private static void RequestImmediateLift()
        {
            if (!_running || !_overlaysActive) return;
            _liftSignal.Set();
        }

        private static bool NeedsTopmostLift(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero || !IsWindow(hwnd) || !IsWindowVisible(hwnd)) return false;

            // Walk upward in Z-order: if ANY visible window outside our overlay set is above us, lift!
            IntPtr prev = GetWindow(hwnd, GW_HWNDPREV);
            int guard = 0;
            while (prev != IntPtr.Zero && guard < 24)
            {
                guard++;
                if (!_overlayHwndSet.Contains(prev.ToInt64()) && IsWindowVisible(prev))
                {
                    return true;
                }
                prev = GetWindow(prev, GW_HWNDPREV);
            }
            return false;
        }

        private static void RefreshShellTrayCache()
        {
            long now = _sw.ElapsedTicks;
            if (_shellTrayHwnd != IntPtr.Zero && IsWindow(_shellTrayHwnd) && (now - _lastTrayCheckTicks < _trayCheckIntervalTicks))
            {
                return;
            }
            _lastTrayCheckTicks = now;
            IntPtr tray = FindWindow("Shell_TrayWnd", null);
            _shellTrayHwnd = tray;
            if (tray != IntPtr.Zero)
            {
                RECT r;
                if (GetWindowRect(tray, out r))
                {
                    _shellTrayRect = r;
                }
            }
        }

        private static bool IsNearTaskbar(int x, int y)
        {
            if (_shellTrayHwnd == IntPtr.Zero) return false;
            RECT r = _shellTrayRect;
            if (r.Right <= r.Left || r.Bottom <= r.Top) return false;
            const int pad = 96;
            return x >= r.Left - pad && x <= r.Right + pad && y >= r.Top - pad && y <= r.Bottom + pad;
        }

        private static bool IsWindowAboveOverlay(IntPtr overlayHwnd, IntPtr targetHwnd)
        {
            if (overlayHwnd == IntPtr.Zero || targetHwnd == IntPtr.Zero) return false;
            IntPtr prev = GetWindow(overlayHwnd, GW_HWNDPREV);
            int guard = 0;
            while (prev != IntPtr.Zero && guard < 40)
            {
                guard++;
                if (prev == targetHwnd) return true;
                prev = GetWindow(prev, GW_HWNDPREV);
            }
            return false;
        }

        private static void LiftOverlaysIfNeeded(bool force)
        {
            if (!_overlaysActive) return;
            RefreshShellTrayCache();
            IntPtr[] hwnds;
            lock (_overlayLock)
            {
                hwnds = _overlayHwnds;
            }
            if (hwnds == null || hwnds.Length == 0) return;

            long now = _sw.ElapsedTicks;
            if (!force && (now - _lastLiftTicks < _minLiftIntervalTicks)) return;

            uint flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS;
            bool liftedAny = false;
            if (_grip != IntPtr.Zero && IsWindow(_grip) && IsWindowVisible(_grip) && (force || NeedsTopmostLift(_grip)))
            {
                SetWindowPos(_grip, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS);
            }
            for (int i = 0; i < hwnds.Length; i++)
            {
                IntPtr h = hwnds[i];
                if (h == IntPtr.Zero || !IsWindow(h)) continue;
                bool belowTray = _shellTrayHwnd != IntPtr.Zero && IsWindowAboveOverlay(h, _shellTrayHwnd);
                if (force || belowTray || NeedsTopmostLift(h))
                {
                    if (belowTray)
                    {
                        // Re-promote topmost band cleanly above Shell_TrayWnd when taskbar just grabbed top Z-order
                        SetWindowPos(h, HWND_NOTOPMOST, 0, 0, 0, 0, flags);
                    }
                    SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, flags);
                    liftedAny = true;
                }
            }
            if (liftedAny)
            {
                _lastLiftTicks = _sw.ElapsedTicks;
            }
        }

        private static void TopmostGuardLoop()
        {
            while (_running)
            {
                bool signaled = _liftSignal.WaitOne(35);
                if (!_running) break;
                if (!_overlaysActive) continue;

                try
                {
                    if (signaled)
                    {
                        // Menu popups / taskbar clicks often finish creating their popup HWND 15-60ms after the click/event
                        LiftOverlaysIfNeeded(true);
                        Thread.Sleep(24);
                        if (_running && _overlaysActive) LiftOverlaysIfNeeded(false);
                        Thread.Sleep(45);
                        if (_running && _overlaysActive) LiftOverlaysIfNeeded(false);
                    }
                    else
                    {
                        LiftOverlaysIfNeeded(false);
                    }
                }
                catch { }
            }
        }

        private static void WinEventCallback(
            IntPtr hWinEventHook,
            uint eventType,
            IntPtr hwnd,
            int idObject,
            int idChild,
            uint dwEventThread,
            uint dwmsEventTime)
        {
            if (eventType == EVENT_SYSTEM_MENUPOPUPSTART ||
                eventType == EVENT_SYSTEM_MENUSTART ||
                eventType == EVENT_SYSTEM_FOREGROUND)
            {
                RequestImmediateLift();
            }
        }

        private static void EnsureBlankCursorTemplate()
        {
            if (_blankCursorTemplate != IntPtr.Zero) return;
            byte[] andMask = new byte[128];
            byte[] xorMask = new byte[128];
            for (int i = 0; i < andMask.Length; i++)
            {
                andMask[i] = 0xFF;
                xorMask[i] = 0x00;
            }
            _blankCursorTemplate = CreateCursor(IntPtr.Zero, 0, 0, 32, 32, andMask, xorMask);
        }

        private static void HideSystemCursor()
        {
            lock (_cursorLock)
            {
                if (_cursorHidden) return;
                EnsureBlankCursorTemplate();
                if (_blankCursorTemplate == IntPtr.Zero) return;

                StartGuard();
                BlankCursors();
                _cursorHidden = true;
            }
        }

        private static void BlankCursors()
        {
            uint[] idsToReplace = new uint[] { OCR_NORMAL, OCR_HAND, OCR_APPSTARTING };
            for (int i = 0; i < idsToReplace.Length; i++)
            {
                IntPtr copy = CopyIcon(_blankCursorTemplate);
                if (copy != IntPtr.Zero)
                {
                    SetSystemCursor(copy, idsToReplace[i]);
                }
            }
        }

        // The user chose another size or colour for the pointer, and Windows has loaded all of them again.
        private static void OnPreferenceChanged(object sender, Microsoft.Win32.UserPreferenceChangedEventArgs e)
        {
            lock (_cursorLock)
            {
                if (_cursorHidden) BlankCursors();
            }
        }

        // "End task" in the Task Manager ends the app with all its children at once, and nobody would be left to bring the
        // arrow back. The guard is nobody's child: the process that started it is gone by then.
        private static bool _guarded;
        private static void StartGuard()
        {
            if (_guarded) return;
            _guarded = true;
            StartSelf("--guard-start " + Process.GetCurrentProcess().Id);
        }

        private static void StartSelf(string arguments)
        {
            try
            {
                ProcessStartInfo info = new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName, arguments);
                info.UseShellExecute = false;
                info.CreateNoWindow = true;
                info.RedirectStandardInput = info.RedirectStandardOutput = info.RedirectStandardError = true; // not the app's pipes
                Process.Start(info);
            }
            catch { }
        }

        private static int Guard(int pid)
        {
            try { Process.GetProcessById(pid).WaitForExit(); } catch { }
            SystemParametersInfo(SPI_SETCURSORS, 0, IntPtr.Zero, 0);
            return 0;
        }

        private static void RestoreSystemCursor()
        {
            lock (_cursorLock)
            {
                if (!_cursorHidden) return;
                SystemParametersInfo(SPI_SETCURSORS, 0, IntPtr.Zero, 0);
                _cursorHidden = false;
            }
        }

        private static void ForceRestoreSystemCursor()
        {
            lock (_cursorLock)
            {
                SystemParametersInfo(SPI_SETCURSORS, 0, IntPtr.Zero, 0);
                _cursorHidden = false;
            }
        }

        private static IntPtr MouseHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                MSLLHOOKSTRUCT info = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));

                switch (msg)
                {
                    case WM_MOUSEMOVE:
                        long now = _sw.ElapsedTicks;
                        if (now - _lastMoveTicks >= _moveIntervalTicks)
                        {
                            _lastMoveTicks = now;
                            _missedMove = null;
                            Enqueue("M " + info.pt.x + " " + info.pt.y);
                            if (IsNearTaskbar(info.pt.x, info.pt.y))
                            {
                                RequestImmediateLift();
                            }
                        }
                        else _missedMove = "M " + info.pt.x + " " + info.pt.y;
                        break;
                    case WM_LBUTTONDOWN:
                        _lastMoveTicks = _sw.ElapsedTicks;
                        _missedMove = null;
                        Enqueue("D 0 " + info.pt.x + " " + info.pt.y);
                        RequestImmediateLift();
                        break;
                    case WM_LBUTTONUP:
                        Enqueue("U 0 " + info.pt.x + " " + info.pt.y);
                        RequestImmediateLift();
                        break;
                    case WM_RBUTTONDOWN:
                        Enqueue("D 1 " + info.pt.x + " " + info.pt.y);
                        RequestImmediateLift();
                        break;
                    case WM_RBUTTONUP:
                        Enqueue("U 1 " + info.pt.x + " " + info.pt.y);
                        RequestImmediateLift();
                        break;
                    case WM_MBUTTONDOWN:
                        Enqueue("D 2 " + info.pt.x + " " + info.pt.y);
                        break;
                    case WM_MBUTTONUP:
                        Enqueue("U 2 " + info.pt.x + " " + info.pt.y);
                        break;
                    case WM_MOUSEWHEEL:
                        short delta = (short)((info.mouseData >> 16) & 0xFFFF);
                        Enqueue("W " + delta + " " + info.pt.x + " " + info.pt.y);
                        break;
                    case WM_MOUSEHWHEEL:
                        short hdelta = (short)((info.mouseData >> 16) & 0xFFFF);
                        Enqueue("W " + hdelta + " " + info.pt.x + " " + info.pt.y);
                        break;
                }
            }
            return CallNextHookEx(_mouseHook, nCode, wParam, lParam);
        }

        private static IntPtr KeyHookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                if (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN)
                {
                    // Privacy guarantee: only the volume keys are told apart. Of every other key the app learns that one was
                    // pressed (K), at most ten times a second, and never which.
                    KBDLLHOOKSTRUCT info = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                    if (info.vkCode == VK_VOLUME_UP)
                    {
                        Enqueue("V up");
                    }
                    else if (info.vkCode == VK_VOLUME_DOWN)
                    {
                        Enqueue("V down");
                    }
                    else if (info.vkCode == VK_VOLUME_MUTE)
                    {
                        Enqueue("V mute");
                    }
                    else if (_sw.ElapsedTicks - _lastKeyTicks > Stopwatch.Frequency / 10)
                    {
                        _lastKeyTicks = _sw.ElapsedTicks;
                        Enqueue("K");
                    }
                }
            }
            return CallNextHookEx(_keyHook, nCode, wParam, lParam);
        }

        private static void Shutdown()
        {
            if (!_running) return;
            _running = false;
            RestoreSystemCursor();
            _outSignal.Set();
            _liftSignal.Set();
            if (_mainThreadId != 0)
            {
                PostThreadMessage(_mainThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
            }
        }

        private static void WriterLoop()
        {
            try
            {
                while (_running || !_outQueue.IsEmpty)
                {
                    string line;
                    while (_outQueue.TryDequeue(out line))
                    {
                        Console.Out.WriteLine(line);
                    }
                    Console.Out.Flush();
                    if (!_running) break;
                    if (_outSignal.WaitOne(40)) continue;
                    string last = Interlocked.Exchange(ref _missedMove, null);
                    if (last != null) Enqueue(last);
                }
            }
            catch
            {
                Shutdown();
            }
        }

        private static void CommandLoop()
        {
            try
            {
                string line;
                while (_running && (line = Console.In.ReadLine()) != null)
                {
                    string cmd = line.Trim();
                    if (cmd == "CURSOR_HIDE")
                    {
                        HideSystemCursor();
                    }
                    else if (cmd == "CURSOR_RESTORE")
                    {
                        RestoreSystemCursor();
                    }
                    else if (cmd == "CURSOR_FORCE_RESTORE")
                    {
                        ForceRestoreSystemCursor();
                    }
                    else if (cmd.StartsWith("OVERLAY_HWNDS "))
                    {
                        SetOverlayHwnds(cmd.Substring("OVERLAY_HWNDS ".Length));
                    }
                    else if (cmd.StartsWith("GRIP_HWND "))
                    {
                        SetGrip(cmd.Substring("GRIP_HWND ".Length));
                    }
                    else if (cmd == "OVERLAY_ACTIVE")
                    {
                        _overlaysActive = true;
                        RequestImmediateLift();
                    }
                    else if (cmd == "OVERLAY_PAUSED")
                    {
                        _overlaysActive = false;
                    }
                    else if (cmd == "PING")
                    {
                        Enqueue("PONG");
                    }
                    else if (cmd == "QUIT")
                    {
                        Shutdown();
                        break;
                    }
                }
            }
            catch
            {
            }
            finally
            {
                Shutdown();
            }
        }

        private static void CursorTypePoller()
        {
            string lastType = "normal";
            while (_running)
            {
                try
                {
                    CURSORINFO ci = new CURSORINFO();
                    ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
                    if (GetCursorInfo(ref ci))
                    {
                        string kind = "normal";
                        if ((ci.flags & CURSOR_SHOWING) == 0)
                        {
                            kind = "hidden";
                        }
                        else if (ci.hCursor == _hIBeam)
                        {
                            kind = "ibeam";
                        }
                        else if (ci.hCursor == _hCross)
                        {
                            kind = "cross";
                        }
                        else if (ci.hCursor == _hWait || ci.hCursor == _hStarting)
                        {
                            kind = "wait";
                        }
                        else if (ci.hCursor == _hHand)
                        {
                            kind = "hand";
                        }
                        else if (ci.hCursor != _hArrow)
                        {
                            kind = "custom"; // a program's own, which is still there when the system's are hidden
                            for (int i = 0; i < _hResizeCursors.Length; i++)
                            {
                                if (ci.hCursor == _hResizeCursors[i])
                                {
                                    kind = "resize";
                                    break;
                                }
                            }
                        }

                        if (kind != lastType)
                        {
                            lastType = kind;
                            Enqueue("C " + kind);
                        }
                    }
                }
                catch { }
                Thread.Sleep(45);
            }
        }

        private static void WatchParentProcess(int parentPid)
        {
            try
            {
                Process parent = Process.GetProcessById(parentPid);
                parent.WaitForExit();
            }
            catch
            {
            }
            finally
            {
                Shutdown();
            }
        }

        // What works on this computer, for CI and for bug reports.
        private static int SelfTest()
        {
            int bad = 0;
            Console.WriteLine("Windows {0}, {1}-bit", Environment.OSVersion.Version, IntPtr.Size * 8);
            EnsureBlankCursorTemplate();
            int before = InkOf(OCR_NORMAL);
            BlankCursors();
            int hidden = InkOf(OCR_NORMAL);
            ForceRestoreSystemCursor();
            int after = InkOf(OCR_NORMAL);
            bool ok = before > 0 && hidden == 0 && after == before;
            if (!ok) bad++;
            Console.WriteLine("{0}  hide the arrow and bring it back: {1} pixels, {2}, {3}", ok ? "ok  " : "FAIL", before, hidden, after);

            _mainThreadId = GetCurrentThreadId();
            _mouseProc = MouseHookCallback;
            _mouseHook = SetWindowsHookEx(WH_MOUSE_LL, _mouseProc, GetModuleHandle(null), 0);
            Thread mover = new Thread(delegate()
            {
                Thread.Sleep(200);
                mouse_event(0x8001, 20000, 20000, 0, UIntPtr.Zero); // move, absolute
                Thread.Sleep(60);
                mouse_event(0x8001, 30000, 30000, 0, UIntPtr.Zero);
                Thread.Sleep(60);
                mouse_event(0x0800, 0, 0, 120, UIntPtr.Zero); // one notch
                Thread.Sleep(200);
                PostThreadMessage(_mainThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
            });
            mover.IsBackground = true;
            mover.Start();
            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref msg);
            UnhookWindowsHookEx(_mouseHook);
            string heard = string.Join(" | ", _outQueue.ToArray());
            ok = heard.Contains("M ") && heard.Contains("W 120");
            if (!ok) bad++;
            Console.WriteLine("{0}  hears the mouse: {1}", ok ? "ok  " : "FAIL", heard);
            string told;
            ok = ArrowSurvivesKill(out told);
            if (!ok) bad++;
            Console.WriteLine("{0}  the arrow is back after the helper was killed: {1}", ok ? "ok  " : "FAIL", told);
            bad += Desk.SelfTest();
            Console.WriteLine("{0} failed", bad);
            return bad > 0 ? 1 : 0;
        }

        // A helper that hides the arrow is ended the hard way, as by the task manager: its guard has to bring the arrow back.
        private static bool ArrowSurvivesKill(out string told)
        {
            int before = InkOf(OCR_NORMAL), hidden = -1, after = -1, waited = 0;
            ProcessStartInfo how = new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName, Process.GetCurrentProcess().Id.ToString());
            how.UseShellExecute = false;
            how.CreateNoWindow = true;
            how.RedirectStandardInput = how.RedirectStandardOutput = true;
            using (Process helper = Process.Start(how))
            {
                helper.OutputDataReceived += delegate { };
                helper.BeginOutputReadLine();
                helper.StandardInput.WriteLine("OVERLAY_ACTIVE");
                helper.StandardInput.WriteLine("CURSOR_HIDE");
                helper.StandardInput.Flush();
                for (int i = 0; i < 80 && hidden != 0; i++)
                {
                    Thread.Sleep(50);
                    hidden = InkOf(OCR_NORMAL);
                }
                Thread.Sleep(600); // the guard gets ready
                helper.Kill();
                for (; waited < 5000 && after != before; waited += 50)
                {
                    Thread.Sleep(50);
                    after = InkOf(OCR_NORMAL);
                }
            }
            told = string.Format("{0} pixels, {1}, {2} after {3} ms", before, hidden, after, waited);
            return before > 0 && hidden == 0 && after == before;
        }

        // How many pixels of a system cursor one can see.
        private static int InkOf(uint id)
        {
            ICONINFO info;
            if (!GetIconInfo(LoadCursor(IntPtr.Zero, new IntPtr((int)id)), out info)) return -1;
            int ink = 0;
            try
            {
                using (System.Drawing.Bitmap mask = System.Drawing.Image.FromHbitmap(info.hbmMask))
                {
                    int rows = info.hbmColor == IntPtr.Zero ? mask.Height / 2 : mask.Height;
                    for (int y = 0; y < rows; y++)
                        for (int x = 0; x < mask.Width; x++)
                            if (mask.GetPixel(x, y).R < 128) ink++;
                }
            }
            finally
            {
                DeleteObject(info.hbmMask);
                if (info.hbmColor != IntPtr.Zero) DeleteObject(info.hbmColor);
            }
            return ink;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ICONINFO
        {
            public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [DllImport("user32.dll")]
        private static extern bool GetIconInfo(IntPtr icon, out ICONINFO info);
        [DllImport("gdi32.dll")]
        private static extern bool DeleteObject(IntPtr thing);
        [DllImport("user32.dll")]
        private static extern void mouse_event(uint flags, int x, int y, int data, UIntPtr extra);

        // win-hook.exe <pid of the app>          the mouse
        // win-hook.exe <pid of the app> --desk   taskbar, windows, sound (win-desk.cs)
        // win-hook.exe --selftest
        public static int Main(string[] args)
        {
            InitDpiAwareness();
            int number = 0;
            if (args.Length == 2 && args[0] == "--guard-start")
            {
                StartSelf("--guard " + args[1]);
                return 0;
            }
            if (args.Length == 2 && args[0] == "--guard") return int.TryParse(args[1], out number) ? Guard(number) : 1;
            if (args.Length == 1 && args[0] == "--selftest") return SelfTest();
            if (args.Length == 2 && args[1] == "--desk") return int.TryParse(args[0], out number) ? Desk.Run(number) : 1;
            CacheStandardCursors();
            _mainThreadId = GetCurrentThreadId();

            AppDomain.CurrentDomain.ProcessExit += delegate { RestoreSystemCursor(); };
            _ctrlHandler = delegate(int ctrlType)
            {
                Shutdown();
                return false;
            };
            SetConsoleCtrlHandler(_ctrlHandler, true);

            if (args != null && args.Length > 0)
            {
                int parentPid;
                if (int.TryParse(args[0], out parentPid) && parentPid > 0)
                {
                    Thread watchdog = new Thread(delegate() { WatchParentProcess(parentPid); });
                    watchdog.IsBackground = true;
                    watchdog.Start();
                }
            }

            Thread writerThread = new Thread(WriterLoop);
            writerThread.IsBackground = true;
            writerThread.Start();

            Thread cmdThread = new Thread(CommandLoop);
            cmdThread.IsBackground = true;
            cmdThread.Start();

            Thread cursorPoller = new Thread(CursorTypePoller);
            cursorPoller.IsBackground = true;
            cursorPoller.Start();

            Thread topmostGuard = new Thread(TopmostGuardLoop);
            topmostGuard.IsBackground = true;
            topmostGuard.Start();

            _mouseProc = MouseHookCallback;
            _keyProc = KeyHookCallback;
            _winEventProc = WinEventCallback;

            IntPtr hMod = GetModuleHandle(null);
            _mouseHook = SetWindowsHookEx(WH_MOUSE_LL, _mouseProc, hMod, 0);
            _keyHook = SetWindowsHookEx(WH_KEYBOARD_LL, _keyProc, hMod, 0);
            Microsoft.Win32.SystemEvents.UserPreferenceChanged += OnPreferenceChanged;
            _winEventHook = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_MENUPOPUPEND,
                IntPtr.Zero,
                _winEventProc,
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS);

            POINT initialPt;
            if (GetCursorPos(out initialPt))
            {
                Enqueue("M " + initialPt.x + " " + initialPt.y);
            }
            Enqueue("READY");

            MSG msg;
            while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                TranslateMessage(ref msg);
                DispatchMessage(ref msg);
            }

            RestoreSystemCursor();

            if (_winEventHook != IntPtr.Zero)
            {
                UnhookWinEvent(_winEventHook);
                _winEventHook = IntPtr.Zero;
            }
            if (_mouseHook != IntPtr.Zero)
            {
                UnhookWindowsHookEx(_mouseHook);
                _mouseHook = IntPtr.Zero;
            }
            if (_keyHook != IntPtr.Zero)
            {
                UnhookWindowsHookEx(_keyHook);
                _keyHook = IntPtr.Zero;
            }
            if (_blankCursorTemplate != IntPtr.Zero)
            {
                DestroyCursor(_blankCursorTemplate);
                _blankCursorTemplate = IntPtr.Zero;
            }

            return 0;
        }
    }
}
