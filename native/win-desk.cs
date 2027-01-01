// What the pets have to know about the desktop: the taskbars and their buttons, windows, full screen, sound.
// It runs in a process of its own (win-hook.exe <pid> --desk): the taskbar may take its time to answer, and the mouse must
// never wait for it.
//
// To the app, one JSON object per line. Places are [x, y, width, height] in real pixels.
//   {"t":"desk","screens":[{"at":[..],"work":[..],"bar":[..]|null,"edge":"bottom","autohide":false,"icons":[[..],..],"exact":true,"full":false}]}
//   {"t":"windows","list":[[id,x,y,w,h,solid],..]}   from front to back; solid = something a pet can stand on
//   {"t":"track","id":1,"at":[..]}   {"t":"lost","id":1}
//   {"t":"sound","level":0.31}
// From the app: TRACK <id> <id> .. | UNTRACK | QUIT
//
// Which windows count is the filter of pet-cursor-win (src/win32/desktop.rs), and what full screen means is puwpet's
// (src/fullscreen.rs); both are under the MIT License.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

namespace MeowCursorHook
{
    internal static class Desk
    {
        [StructLayout(LayoutKind.Sequential)]
        internal struct RECT
        {
            public int L, T, R, B;
            public int W { get { return R - L; } }
            public int H { get { return B - T; } }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MONITORINFO
        {
            public int cbSize;
            public RECT monitor;
            public RECT work;
            public uint flags;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct APPBARDATA
        {
            public int cbSize;
            public IntPtr hWnd;
            public uint message;
            public uint edge;
            public RECT rc;
            public IntPtr lParam;
        }

        private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
        private delegate bool EnumMonitorsProc(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr lParam);

        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumWindowsProc proc, IntPtr lParam);
        [DllImport("user32.dll")] private static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EnumMonitorsProc proc, IntPtr lParam);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
        [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
        [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr hwnd, int index);
        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
        [DllImport("user32.dll")] private static extern bool GetLayeredWindowAttributes(IntPtr hwnd, out uint key, out byte alpha, out uint flags);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hwnd, StringBuilder name, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindow(string cls, string title);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int what, out RECT value, int size);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int what, out int value, int size);
        [DllImport("shell32.dll")] private static extern IntPtr SHAppBarMessage(uint message, ref APPBARDATA data);
        [DllImport("shell32.dll")] private static extern int SHQueryUserNotificationState(out int state);

        private const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
        private const int WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000;
        private const int WS_EX_TRANSPARENT = 0x20, WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000, WS_EX_LAYERED = 0x80000, WS_EX_NOACTIVATE = 0x8000000;
        private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9, DWMWA_CLOAKED = 14;

        // As wide as the screen, but no app: the desktop and the layers Windows itself puts over it.
        private static readonly HashSet<string> Shell = new HashSet<string> {
            "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "XamlExplorerHostIslandWindow", "ForegroundStaging",
            "Windows.UI.Core.CoreWindow", "TopLevelWindowForOverflowXamlIsland"
        };

        private sealed class Win
        {
            public IntPtr hwnd;
            public RECT at;    // what you see of it
            public RECT outer; // with the invisible borders: full-screen windows are exactly as large as the screen
            public bool solid;
        }

        private sealed class Screen
        {
            public IntPtr handle;
            public RECT at, work, bar;
            public bool hasBar, full;
            public IntPtr tray;
            public string edge = "bottom";
        }

        private static uint _parentPid;
        private static readonly object _out = new object();
        private static readonly Dictionary<string, string> _last = new Dictionary<string, string>();

        // The same thing twice is said once.
        private static void Say(string kind, string json)
        {
            lock (_out)
            {
                string before;
                if (_last.TryGetValue(kind, out before) && before == json) return;
                _last[kind] = json;
                try
                {
                    Console.Out.WriteLine(json);
                    Console.Out.Flush();
                }
                catch
                {
                    Environment.Exit(0); // nobody listens any more
                }
            }
        }

        private static string Place(RECT r)
        {
            return "[" + r.L + "," + r.T + "," + r.W + "," + r.H + "]";
        }

        // ---------------------------------------------------------------- windows
        private static string ClassOf(IntPtr hwnd)
        {
            StringBuilder name = new StringBuilder(128);
            GetClassName(hwnd, name, name.Capacity);
            return name.ToString();
        }

        private static bool Frame(IntPtr hwnd, out RECT r)
        {
            if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) == 0 && r.W > 0) return true;
            return GetWindowRect(hwnd, out r);
        }

        private static List<Win> Windows()
        {
            List<Win> list = new List<Win>();
            EnumWindows(delegate(IntPtr hwnd, IntPtr unused)
            {
                if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
                string cls = ClassOf(hwnd);
                if (cls == "Progman") return false; // everything after this lies behind the desktop (Win+D)
                if (Shell.Contains(cls)) return true;
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == _parentPid) return true;
                int cloaked;
                if (DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0) return true;
                int ex = GetWindowLong(hwnd, GWL_EXSTYLE), style = GetWindowLong(hwnd, GWL_STYLE);
                if ((ex & WS_EX_TRANSPARENT) != 0) return true;                                // overlays one clicks through
                if ((ex & WS_EX_TOOLWINDOW) != 0 && (ex & WS_EX_NOACTIVATE) != 0) return true; // input methods, badges
                if ((ex & WS_EX_LAYERED) != 0)
                {
                    uint key, flags;
                    byte alpha;
                    if (GetLayeredWindowAttributes(hwnd, out key, out alpha, out flags))
                    {
                        if ((flags & 2) != 0 && alpha < 20) return true;
                    }
                    else if ((style & WS_THICKFRAME) == 0) return true; // every pixel has its own alpha: screenshot tools, other overlays
                }
                Win w = new Win();
                w.hwnd = hwnd;
                if (!GetWindowRect(hwnd, out w.outer) || !Frame(hwnd, out w.at)) return true;
                if (w.at.W < 40 || w.at.H < 40) return true;
                bool framed = (style & WS_CAPTION) == WS_CAPTION || (style & WS_THICKFRAME) != 0 || (ex & WS_EX_APPWINDOW) != 0;
                w.solid = framed && (ex & WS_EX_TOOLWINDOW) == 0;
                list.Add(w);
                return list.Count < 60;
            }, IntPtr.Zero);
            return list;
        }

        private static bool Same(RECT a, RECT b)
        {
            return Math.Abs(a.L - b.L) <= 1 && Math.Abs(a.T - b.T) <= 1 && Math.Abs(a.R - b.R) <= 1 && Math.Abs(a.B - b.B) <= 1;
        }

        private static long Overlap(RECT a, RECT b)
        {
            long w = Math.Min(a.R, b.R) - Math.Max(a.L, b.L), h = Math.Min(a.B, b.B) - Math.Max(a.T, b.T);
            return w > 0 && h > 0 ? w * h : 0;
        }

        // ---------------------------------------------------------------- screens and taskbars
        private static List<Screen> Screens(List<Win> windows)
        {
            List<Screen> all = new List<Screen>();
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr unused)
            {
                MONITORINFO info = new MONITORINFO();
                info.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
                if (!GetMonitorInfo(monitor, ref info)) return true;
                Screen s = new Screen();
                s.handle = monitor;
                s.at = info.monitor;
                s.work = info.work;
                all.Add(s);
                return true;
            }, IntPtr.Zero);

            List<IntPtr> trays = new List<IntPtr>();
            IntPtr tray = FindWindow("Shell_TrayWnd", null);
            if (tray != IntPtr.Zero) trays.Add(tray);
            IntPtr more = IntPtr.Zero;
            while ((more = FindWindowEx(IntPtr.Zero, more, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) trays.Add(more);
            foreach (IntPtr t in trays)
            {
                RECT r;
                if (!IsWindowVisible(t) || !GetWindowRect(t, out r)) continue;
                IntPtr on = MonitorFromWindow(t, 2);
                foreach (Screen s in all)
                {
                    if (s.handle != on || s.hasBar) continue;
                    s.hasBar = true;
                    s.tray = t;
                    s.bar = r;
                    bool flat = r.W >= r.H;
                    s.edge = flat
                        ? ((r.T + r.B) / 2 > (s.at.T + s.at.B) / 2 ? "bottom" : "top")
                        : ((r.L + r.R) / 2 > (s.at.L + s.at.R) / 2 ? "right" : "left");
                }
            }

            foreach (Screen s in all)
            {
                foreach (Win w in windows)
                {
                    if (!w.solid && !Same(w.outer, s.at)) continue;
                    if (Overlap(w.at, s.at) * 7 < (long)s.at.W * s.at.H) continue; // a small one in front of a film does not matter
                    s.full = Same(w.outer, s.at);
                    break;
                }
            }
            int state;
            if (SHQueryUserNotificationState(out state) == 0 && (state == 3 || state == 4)) // a Direct3D game, a presentation
            {
                IntPtr on = MonitorFromWindow(GetForegroundWindow(), 1);
                foreach (Screen s in all) if (s.handle == on) s.full = true;
            }
            return all;
        }

        private static bool AutoHide()
        {
            APPBARDATA data = new APPBARDATA();
            data.cbSize = Marshal.SizeOf(typeof(APPBARDATA));
            return (SHAppBarMessage(4, ref data).ToInt64() & 1) != 0; // ABM_GETSTATE, ABS_AUTOHIDE
        }

        // ---------------------------------------------------------------- the buttons of the taskbar
        private static readonly Dictionary<IntPtr, List<RECT>> _icons = new Dictionary<IntPtr, List<RECT>>();
        private static readonly AutoResetEvent _askIcons = new AutoResetEvent(true);

        private static IntPtr Inside(IntPtr parent, params string[] path)
        {
            foreach (string cls in path)
            {
                parent = FindWindowEx(parent, IntPtr.Zero, cls, null);
                if (parent == IntPtr.Zero) break;
            }
            return parent;
        }

        private static List<RECT> Buttons(IntPtr hwnd, bool onlyApps)
        {
            List<RECT> found = new List<RECT>();
            CacheRequest ask = new CacheRequest();
            ask.Add(AutomationElement.BoundingRectangleProperty);
            ask.Add(AutomationElement.ClassNameProperty);
            ask.Add(AutomationElement.AutomationIdProperty);
            ask.AutomationElementMode = AutomationElementMode.None;
            AutomationElement bar = AutomationElement.FromHandle(hwnd); // before Activate: under it one gets only copies
            using (ask.Activate())
            {
                AutomationElementCollection all = bar.FindAll(
                    TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button));
                foreach (AutomationElement e in all)
                {
                    string cls = e.Cached.ClassName ?? "", id = e.Cached.AutomationId ?? "";
                    // Windows 11: the buttons of apps, and the start button. Windows 10: the list holds nothing but apps.
                    if (onlyApps && !cls.StartsWith("Taskbar.TaskListButton") && id != "StartButton") continue;
                    System.Windows.Rect r = e.Cached.BoundingRectangle;
                    if (r.IsEmpty || double.IsInfinity(r.Width) || r.Width < 8 || r.Height < 8) continue;
                    RECT at = new RECT();
                    at.L = (int)Math.Round(r.Left);
                    at.T = (int)Math.Round(r.Top);
                    at.R = (int)Math.Round(r.Right);
                    at.B = (int)Math.Round(r.Bottom);
                    found.Add(at);
                }
            }
            return found;
        }

        private static List<RECT> IconsOf(IntPtr tray)
        {
            List<RECT> found = Buttons(tray, true);
            if (found.Count > 1) return found;
            IntPtr list = Inside(tray, "ReBarWindow32", "MSTaskSwWClass", "MSTaskListWClass");
            if (list == IntPtr.Zero) list = Inside(tray, "WorkerW", "MSTaskListWClass"); // on a second screen
            if (list == IntPtr.Zero || !IsWindowVisible(list)) return found;
            List<RECT> old = Buttons(list, false);
            return old.Count > 0 ? old : found;
        }

        private static void IconLoop()
        {
            while (true)
            {
                _askIcons.WaitOne(4000);
                List<IntPtr> trays = new List<IntPtr>();
                foreach (Screen s in _screens) if (s.hasBar && !s.full) trays.Add(s.tray);
                foreach (IntPtr tray in trays)
                {
                    try
                    {
                        List<RECT> found = IconsOf(tray);
                        found.Sort(delegate(RECT a, RECT b) { return a.L != b.L ? a.L.CompareTo(b.L) : a.T.CompareTo(b.T); });
                        lock (_icons) _icons[tray] = found;
                    }
                    catch { } // explorer.exe is starting again, or a button went away meanwhile
                }
                Thread.Sleep(700); // at most this often, whatever happens
            }
        }

        // ---------------------------------------------------------------- sound
        [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
        private class MMDeviceEnumerator { }

        [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator
        {
            [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
            [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
        }

        [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice
        {
            [PreserveSig] int Activate(ref Guid iid, int context, IntPtr args, [MarshalAs(UnmanagedType.IUnknown)] out object thing);
        }

        [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioMeterInformation
        {
            [PreserveSig] int GetPeakValue(out float peak);
        }

        private static IAudioMeterInformation Meter()
        {
            IMMDevice device;
            if (((IMMDeviceEnumerator)new MMDeviceEnumerator()).GetDefaultAudioEndpoint(0, 1, out device) != 0) return null;
            Guid iid = typeof(IAudioMeterInformation).GUID;
            object thing;
            return device.Activate(ref iid, 1, IntPtr.Zero, out thing) == 0 ? (IAudioMeterInformation)thing : null;
        }

        private static void SoundLoop()
        {
            IAudioMeterInformation meter = null;
            int age = 0;
            while (true)
            {
                float loudest = 0;
                try
                {
                    if (meter == null || ++age > 10) // the headphones may have been plugged in
                    {
                        meter = Meter();
                        age = 0;
                    }
                    for (int i = 0; i < 5 && meter != null; i++) // a beat may fall between two looks
                    {
                        float peak;
                        if (meter.GetPeakValue(out peak) != 0)
                        {
                            meter = null;
                            break;
                        }
                        loudest = Math.Max(loudest, peak);
                        Thread.Sleep(40);
                    }
                }
                catch { meter = null; }
                double level = loudest < 0.004 ? 0 : Math.Ceiling(loudest * 20) / 20;
                Say("sound", "{\"t\":\"sound\",\"level\":" + level.ToString("0.##", CultureInfo.InvariantCulture) + "}");
                Thread.Sleep(600);
            }
        }

        // ---------------------------------------------------------------- the windows that pets stand on
        private static volatile long[] _tracked = new long[0];
        private static readonly AutoResetEvent _trackSignal = new AutoResetEvent(false);

        private static void Track(string ids)
        {
            List<long> list = new List<long>();
            foreach (string word in ids.Split(' '))
            {
                long id;
                if (long.TryParse(word, out id) && id != 0) list.Add(id);
            }
            lock (_out) foreach (long id in list) _last.Remove("track" + id); // told anew, even if nothing has moved
            _tracked = list.ToArray();
            _trackSignal.Set();
        }

        private static void TrackLoop()
        {
            Dictionary<long, string> was = new Dictionary<long, string>();
            long quiet = 0;
            while (true)
            {
                long[] ids = _tracked;
                if (ids.Length == 0)
                {
                    was.Clear();
                    _trackSignal.WaitOne();
                    continue;
                }
                bool moved = false;
                foreach (long id in ids)
                {
                    IntPtr hwnd = new IntPtr(id);
                    RECT r;
                    string before, say = "{\"t\":\"lost\",\"id\":" + id + "}";
                    if (IsWindow(hwnd) && IsWindowVisible(hwnd) && !IsIconic(hwnd) && Frame(hwnd, out r)) say = "{\"t\":\"track\",\"id\":" + id + ",\"at\":" + Place(r) + "}";
                    if (!was.TryGetValue(id, out before) || before != say) moved = true;
                    was[id] = say;
                    Say("track" + id, say);
                }
                // As often as the screen shows a new picture while one moves or may begin to, else now and then.
                quiet = moved || (GetAsyncKeyState(1) & 0x8000) != 0 ? 0 : quiet + 1;
                _trackSignal.WaitOne(quiet < 40 ? 15 : 90);
            }
        }

        // ----------------------------------------------------------------
        private static volatile List<Screen> _screens = new List<Screen>();

        private static string DeskJson(List<Screen> screens, bool autohide)
        {
            StringBuilder s = new StringBuilder("{\"t\":\"desk\",\"screens\":[");
            for (int i = 0; i < screens.Count; i++)
            {
                Screen d = screens[i];
                if (i > 0) s.Append(',');
                s.Append("{\"at\":").Append(Place(d.at)).Append(",\"work\":").Append(Place(d.work));
                s.Append(",\"bar\":").Append(d.hasBar ? Place(d.bar) : "null").Append(",\"edge\":\"").Append(d.edge).Append('"');
                s.Append(",\"autohide\":").Append(autohide ? "true" : "false").Append(",\"icons\":[");
                List<RECT> icons = null;
                if (d.hasBar) lock (_icons) _icons.TryGetValue(d.tray, out icons);
                for (int k = 0; icons != null && k < icons.Count; k++)
                {
                    if (k > 0) s.Append(',');
                    s.Append(Place(icons[k]));
                }
                s.Append("],\"exact\":true,\"full\":").Append(d.full ? "true" : "false").Append('}');
            }
            return s.Append("]}").ToString();
        }

        private static string WindowsJson(List<Win> windows)
        {
            StringBuilder s = new StringBuilder("{\"t\":\"windows\",\"list\":[");
            for (int i = 0; i < windows.Count; i++)
            {
                Win w = windows[i];
                if (i > 0) s.Append(',');
                s.Append('[').Append(w.hwnd.ToInt64()).Append(',').Append(w.at.L).Append(',').Append(w.at.T).Append(',');
                s.Append(w.at.W).Append(',').Append(w.at.H).Append(',').Append(w.solid ? 1 : 0).Append(']');
            }
            return s.Append("]}").ToString();
        }

        private static Thread Start(ThreadStart work)
        {
            Thread t = new Thread(work);
            t.IsBackground = true;
            t.Start();
            return t;
        }

        internal static int Run(int parentPid)
        {
            _parentPid = (uint)parentPid;
            Start(delegate
            {
                try
                {
                    string line;
                    while ((line = Console.In.ReadLine()) != null && line.Trim() != "QUIT")
                    {
                        string cmd = line.Trim();
                        if (cmd == "UNTRACK") Track("");
                        else if (cmd.StartsWith("TRACK ")) Track(cmd.Substring(6));
                    }
                }
                catch { }
                Environment.Exit(0);
            });
            Start(delegate
            {
                try { Process.GetProcessById(parentPid).WaitForExit(); } catch { }
                Environment.Exit(0);
            });
            _screens = Screens(Windows());
            Start(IconLoop);
            Start(SoundLoop);
            Start(TrackLoop);

            string before = "";
            while (true)
            {
                try
                {
                    List<Win> windows = Windows();
                    List<Screen> screens = Screens(windows);
                    _screens = screens;
                    string list = WindowsJson(windows);
                    Say("windows", list);
                    string desk = DeskJson(screens, AutoHide());
                    Say("desk", desk);
                    // A window more or less is a button more or less.
                    string now = windows.Count + "/" + desk.Length;
                    if (now != before) _askIcons.Set();
                    before = now;
                }
                catch { } // a window went away while we looked at it
                Thread.Sleep(200);
            }
        }

        internal static int SelfTest()
        {
            int bad = 0;
            List<Win> windows = Windows();
            List<Screen> screens = Screens(windows);
            Console.WriteLine("      {0} windows, {1} a pet can stand on", windows.Count, windows.FindAll(delegate(Win w) { return w.solid; }).Count);
            foreach (Win w in windows) Console.WriteLine("        {0} {1}{2}", ClassOf(w.hwnd), Place(w.at), w.solid ? " solid" : "");
            foreach (Screen s in screens)
            {
                Console.WriteLine("      screen {0} work {1} bar {2} {3} autohide {4} full {5}", Place(s.at), Place(s.work), s.hasBar ? Place(s.bar) : "none", s.edge, AutoHide(), s.full);
                if (!s.hasBar) continue;
                try
                {
                    Stopwatch time = Stopwatch.StartNew();
                    List<RECT> icons = IconsOf(s.tray);
                    lock (_icons) _icons[s.tray] = icons;
                    Console.WriteLine("      {0} taskbar buttons in {1} ms", icons.Count, time.ElapsedMilliseconds);
                }
                catch (Exception e)
                {
                    bad++;
                    Console.WriteLine("FAIL  taskbar buttons: {0}", e.Message);
                }
            }
            if (screens.Count == 0) bad++;
            Console.WriteLine("{0}  screens: {1}", screens.Count > 0 ? "ok  " : "FAIL", screens.Count);
            Console.WriteLine("      " + DeskJson(screens, AutoHide()));
            try
            {
                IAudioMeterInformation meter = Meter();
                float peak = 0;
                if (meter != null) meter.GetPeakValue(out peak);
                Console.WriteLine("      sound: {0} {1}", meter == null ? "no speaker" : "readable", peak);
            }
            catch (Exception e) { Console.WriteLine("      sound: " + e.Message); }
            return bad;
        }
    }
}
