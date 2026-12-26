using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Collections.Generic;

internal static class Launcher
{
    const string Build = "__PAYLOAD_HASH__";
    const string CourseBuild = "__COURSE_BUILD__";
    static string logDir;
    static Mutex mutex;
    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        int port = 5173, exitAfter = 0;
        bool browser = true;
        foreach (string arg in args) {
            if (arg == "--no-browser") browser = false;
            else if (arg.StartsWith("--port=")) port = int.Parse(arg.Substring(7));
            else if (arg.StartsWith("--exit-after=")) exitAfter = int.Parse(arg.Substring(13));
        }
        string url = "http://127.0.0.1:" + port;
        logDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SignalLab", "logs");
        try {
            if (port < 1024 || port > 65535) throw new Exception("端口范围无效。");
            Directory.CreateDirectory(logDir);
            bool created;
            mutex = new Mutex(true, "Local\\SignalLab-Course-" + port, out created);
            if (!created) {
                for (int i = 0; i < 100 && Probe(url) == 0; i++) Thread.Sleep(200);
                int existing = Reuse(url, browser);
                if (existing < 0) throw new Exception("课程仍在准备中，请稍后再次打开。日志目录：" + logDir);
                return existing;
            }
            int reuse = Reuse(url, browser);
            if (reuse >= 0) return reuse;
            var listener = new TcpListener(IPAddress.Loopback, port);
            try { listener.Start(); } catch { throw new Exception("端口 " + port + " 已被其他程序占用。请关闭占用程序后重新运行。也可用 --port=5174 启动。"); } finally { listener.Stop(); }
            var cache = new CacheStore(Path.GetDirectoryName(logDir), Build, Assembly.GetExecutingAssembly(), Log);
            using (var lease = cache.Prepare())
            using (var job = new ChildJob())
            using (var process = new Process()) {
                string root = cache.Root;
                process.StartInfo = new ProcessStartInfo(Path.Combine(root, "node.exe"), "server/index.ts --production") {
                    WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
                    RedirectStandardOutput = true, RedirectStandardError = true
                };
                process.StartInfo.EnvironmentVariables["PORT"] = port.ToString();
                process.StartInfo.EnvironmentVariables["SIGNAL_LAB_DATA"] = Path.Combine(Path.GetDirectoryName(logDir), "data");
                process.StartInfo.EnvironmentVariables["NGSPICE_PATH"] = Path.Combine(root, "tools", "ngspice", "Spice64", "bin", "ngspice_con.exe");
                process.StartInfo.EnvironmentVariables.Remove("NODE_OPTIONS");
                process.StartInfo.EnvironmentVariables.Remove("NODE_PATH");
                process.OutputDataReceived += (s, e) => { if (e.Data != null) Log(e.Data); };
                process.ErrorDataReceived += (s, e) => { if (e.Data != null) Log(e.Data); };
                process.Start();
                try { job.Attach(process); } catch { process.Kill(); throw; }
                process.BeginOutputReadLine(); process.BeginErrorReadLine();
                bool ready = false;
                for (int i = 0; i < 100; i++) {
                    if (process.HasExited) break;
                    if (Healthy(url)) { ready = true; break; }
                    Thread.Sleep(200);
                }
                if (!ready) throw new Exception("课程服务未能启动。请查看日志：" + logDir);
                if (browser) Open(url);
                using (var context = new TrayContext(url, process, exitAfter, cache)) Application.Run(context);
            }
            return 0;
        } catch (Exception e) {
            Log(e.ToString());
            if (browser) MessageBox.Show(e.Message, "Signal Lab 启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        } finally { if (mutex != null) mutex.Dispose(); }
    }
    static bool Healthy(string url) { return Probe(url) == 1; }
    static int Reuse(string url, bool browser) {
        int state = Probe(url);
        if (state == 0) return -1;
        if (state == 2) {
            const string message = "此端口正在运行其他版本的 Signal Lab。请在系统托盘退出旧课程服务，再运行新版 EXE。学习记录保留在原浏览器地址。";
            Log(message + " Expected build: " + CourseBuild);
            if (browser) MessageBox.Show(message, "Signal Lab · 需要更新运行版本", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 2;
        }
        if (browser) Open(url);
        return 0; // Never take over a service owned by another launcher.
    }
    static int Probe(string url) {
        try {
            var request = (HttpWebRequest)WebRequest.Create(url + "/api/health");
            request.Timeout = 600; request.Proxy = null;
            using (var response = request.GetResponse())
            using (var reader = new StreamReader(response.GetResponseStream()))
            {
                var data = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                if (data == null || !data.ContainsKey("app") || Convert.ToString(data["app"]) != "signal-lab") return 0;
                return data.ContainsKey("buildId") && Convert.ToString(data["buildId"]) == CourseBuild &&
                    data.ContainsKey("webBuildId") && Convert.ToString(data["webBuildId"]) == CourseBuild &&
                    data.ContainsKey("buildMatched") && true.Equals(data["buildMatched"]) ? 1 : 2;
            }
        } catch { return 0; }
    }
    static void ManageStorage(CacheStore cache) {
        try {
            var rows = cache.Inspect();
            long total = 0, reclaimable = 0;
            var selected = new List<string>();
            var keep = new List<string>();
            foreach (var row in rows) {
                total += row.Bytes;
                if (row.Removable) { reclaimable += row.Bytes; selected.Add(row.Id); }
                if (row.Active || row.Rollback)
                    keep.Add(row.Id.Substring(0, 10) + " · " + (row.Id == Build ? "当前版本" : row.Active ? "其他运行实例" : "保留的回退版本"));
            }
            string summary = "当前课程构建 " + CourseBuild.Substring(0, 12) + "\n" +
                "版本缓存 " + rows.Count + " 个 · " + (total / 1048576.0).ToString("F0") + " MiB\n\n" +
                String.Join("\n", keep.ToArray());
            if (selected.Count == 0) { MessageBox.Show(summary + "\n\n没有可清理的旧版本缓存。", "Signal Lab · 版本与存储"); return; }
            if (MessageBox.Show(summary + "\n\n清理 " + selected.Count + " 个未使用的旧版本解包缓存，约 " +
                (reclaimable / 1048576.0).ToString("F0") + " MiB？学习记录仍在浏览器中。旧版 EXE 下次运行可重新解包。",
                "Signal Lab · 版本与存储", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes) {
                int removed = cache.RemoveOld(selected);
                MessageBox.Show("已清理 " + removed + " 个旧版本缓存。" + (removed == selected.Count ? "" : " 正在使用或无法安全清理的目录已保留。"),
                    "Signal Lab · 版本与存储");
            }
        } catch (Exception error) {
            Log(error.ToString());
            MessageBox.Show("无法检查或清理课程缓存：" + error.Message, "Signal Lab · 版本与存储");
        }
    }
    static readonly object logLock = new object();
    static void Log(string text) { try { lock (logLock) File.AppendAllText(Path.Combine(logDir, "launcher-" + DateTime.Now.ToString("yyyy-MM-dd") + ".log"), DateTime.Now.ToString("s") + " " + text + Environment.NewLine); } catch { } }
    static void Open(string target) { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
    sealed class TrayContext : ApplicationContext {
        readonly NotifyIcon icon;
        readonly Icon trayIcon;
        readonly System.Windows.Forms.Timer timer;
        readonly ContextMenuStrip menu;
        public TrayContext(string url, Process process, int exitAfter, CacheStore cache) {
            menu = new ContextMenuStrip();
            menu.Items.Add("打开课程", null, (s, e) => Open(url));
            menu.Items.Add("查看运行日志", null, (s, e) => Open(logDir));
            menu.Items.Add("版本与存储", null, (s, e) => ManageStorage(cache));
            menu.Items.Add("退出课程服务", null, (s, e) => ExitThread());
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("signal-lab.ico")) {
                if (stream == null) throw new InvalidOperationException("课程图标资源缺失，请重新打包。");
                using (var resourceIcon = new Icon(stream, new Size(32,32))) trayIcon = (Icon)resourceIcon.Clone();
            }
            icon = new NotifyIcon { Icon = trayIcon, Text = "Signal Lab · 课程运行中", ContextMenuStrip = menu, Visible = true };
            icon.DoubleClick += (s, e) => Open(url);
            timer = new System.Windows.Forms.Timer { Interval = 1000 };
            var watch = Stopwatch.StartNew();
            timer.Tick += (s, e) => {
                if (process.HasExited) {
                    timer.Stop(); MessageBox.Show("课程服务已停止，请重新运行 EXE。日志位于：" + logDir, "Signal Lab"); ExitThread();
                } else if (exitAfter > 0 && watch.ElapsedMilliseconds >= exitAfter) ExitThread();
            };
            timer.Start();
        }
        protected override void Dispose(bool disposing) { if (disposing) { timer.Dispose(); icon.Visible = false; icon.Dispose(); trayIcon.Dispose(); menu.Dispose(); } base.Dispose(disposing); }
    }
    sealed class ChildJob : IDisposable {
        IntPtr handle;
        [StructLayout(LayoutKind.Sequential)] struct Basic { public long PerProcess, PerJob; public uint Flags; public UIntPtr Min, Max; public uint Active; public UIntPtr Affinity; public uint Priority, Scheduling; }
        [StructLayout(LayoutKind.Sequential)] struct Io { public ulong ReadOps, WriteOps, OtherOps, ReadBytes, WriteBytes, OtherBytes; }
        [StructLayout(LayoutKind.Sequential)] struct Extended { public Basic Limits; public Io Counters; public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory; }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int type, ref Extended data, uint size);
        [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
        public ChildJob() {
            handle = CreateJobObject(IntPtr.Zero, null);
            var data = new Extended(); data.Limits.Flags = 0x2000; // KILL_ON_JOB_CLOSE: includes SPICE descendants.
            if (handle == IntPtr.Zero || !SetInformationJobObject(handle, 9, ref data, (uint)Marshal.SizeOf(typeof(Extended)))) { Dispose(); throw new Exception("无法创建课程进程管理容器。"); }
        }
        public void Attach(Process process) { if (!AssignProcessToJobObject(handle, process.Handle)) throw new Exception("无法管理课程后台进程。"); }
        public void Dispose() { if (handle != IntPtr.Zero) { CloseHandle(handle); handle = IntPtr.Zero; } }
    }
}
