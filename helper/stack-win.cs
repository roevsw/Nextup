// Prints the ordinary windows on screen, front to back, each time they change:
// one JSON line of [id, pid, x, y, width, height]. Reads no titles or contents.
// The desktop comes last. Stops when Nextup closes its end of the pipe.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

static class Stack {
  delegate bool EnumProc(IntPtr w, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr w, int i);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w, out Rect r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w, int a, out int v, int size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr w, int a, out Rect v, int size);

  const int ExStyle = -20, Topmost = 0x8, ToolWindow = 0x80, NoActivate = 0x08000000, Cloaked = 14, FrameBounds = 9;

  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);

  static void Main(string[] args) {
    // "busy" answers one question: is a slide show, film or game using the whole screen?
    if (args.Length > 0 && args[0] == "busy") {
      int state;
      bool busy = SHQueryUserNotificationState(out state) == 0 && state >= 2 && state <= 4;
      Console.Out.WriteLine(busy ? "busy" : "free");
      return;
    }
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
    var watch = new Thread(() => { while (Console.In.Read() >= 0) { } Environment.Exit(0); });
    watch.IsBackground = true;
    watch.Start();
    string last = "";
    while (true) {
      var rows = new List<string>();
      string desktop = null;
      EnumWindows((w, l) => {
        if (!IsWindowVisible(w) || IsIconic(w)) return true;
        var name = new StringBuilder(64);
        GetClassName(w, name, 64);
        Rect r;
        if (DwmGetWindowAttribute(w, FrameBounds, out r, 16) != 0 && !GetWindowRect(w, out r)) return true;
        uint pid;
        GetWindowThreadProcessId(w, out pid);
        string row = string.Format("[{0},{1},{2},{3},{4},{5}]", w.ToInt64(), pid, r.L, r.T, r.R - r.L, r.B - r.T);
        if (name.ToString() == "Progman" || name.ToString() == "WorkerW") { if (desktop == null) desktop = row; return true; }
        int style = GetWindowLong(w, ExStyle), cloaked;
        if ((style & Topmost) != 0) return true;
        // Nextup's own layers are tool windows that cannot be activated; keep those, skip other tool windows.
        if ((style & ToolWindow) != 0 && (style & NoActivate) == 0) return true;
        if (DwmGetWindowAttribute(w, Cloaked, out cloaked, 4) == 0 && cloaked != 0) return true;
        if (r.R - r.L < 50 || r.B - r.T < 50) return true;
        rows.Add(row);
        return true;
      }, IntPtr.Zero);
      string line = "{\"windows\":[" + string.Join(",", rows) + "],\"desktop\":" + (desktop ?? "null") + "}";
      if (line != last) { Console.Out.WriteLine(line); Console.Out.Flush(); last = line; }
      Thread.Sleep(100);
    }
  }
}
