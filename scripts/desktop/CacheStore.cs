using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

internal sealed class CacheStore
{
    readonly string versions, build;
    readonly Action<string> log;
    readonly Assembly resources;
    const string CatalogLock = "Local\\SignalLab-Cache-Catalog";

    public CacheStore(string dataDirectory, string build, Assembly resources, Action<string> log)
    {
        if (!Regex.IsMatch(build, "^[a-f0-9]{24}$")) throw new ArgumentException("课程缓存版本标识无效。");
        versions = Path.GetFullPath(Path.Combine(dataDirectory, "versions"));
        this.build = build;
        this.resources = resources;
        this.log = log;
    }

    public string Root { get { return Path.Combine(versions, build); } }

    public FileStream Prepare()
    {
        using (var catalog = new Lock(CatalogLock))
        {
            Directory.CreateDirectory(versions);
            if (!PlainDirectory(versions)) throw new IOException("课程缓存目录不是普通目录。");
            if (!Complete(Root)) Repair();
            string leasePath = LeasePath(build);
            if (!File.Exists(leasePath)) using (File.Create(leasePath)) { }
            if (!PlainFile(leasePath)) throw new IOException("课程版本锁文件无效。");
            var lease = File.Open(leasePath, FileMode.Open, FileAccess.Read, FileShare.Read);
            try {
                string stamp = Child(Root, ".last-used");
                if (!File.Exists(stamp) || PlainFile(stamp)) File.WriteAllText(stamp, DateTime.UtcNow.ToString("O"));
            }
            catch { }
            return lease;
        }
    }

    void Repair()
    {
        if (IsInUse(build, Root)) throw new IOException("课程资源需要修复。请先退出正在使用此版本的课程实例，再启动 EXE。");
        string temp = Root + "-repair-" + Guid.NewGuid().ToString("N");
        string previous = Root + "-previous-" + Guid.NewGuid().ToString("N");
        Directory.CreateDirectory(temp);
        try
        {
            using (var stream = resources.GetManifestResourceStream("payload.zip"))
            using (var archive = new ZipArchive(stream, ZipArchiveMode.Read))
                foreach (var entry in archive.Entries)
                {
                    string target = Child(temp, entry.FullName);
                    if (entry.Name.Length == 0) { Directory.CreateDirectory(target); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(target));
                    using (var input = entry.Open())
                    using (var output = File.Create(target)) input.CopyTo(output);
                }
            File.WriteAllText(Path.Combine(temp, ".complete"), build);
            if (!Complete(temp)) throw new IOException("内置课程资源校验失败。请重新获取 EXE。");
            if (Directory.Exists(Root))
            {
                if (!PlainDirectory(Root)) throw new IOException("课程版本目录不是普通目录。");
                Directory.Move(Root, previous);
            }
            try { Directory.Move(temp, Root); }
            catch
            {
                if (Directory.Exists(previous) && !Directory.Exists(Root)) Directory.Move(previous, Root);
                throw;
            }
            TryRemove(previous);
            log("课程缓存已解包并通过清单校验：" + build);
        }
        finally { TryRemove(temp); }
    }

    bool Complete(string root)
    {
        try
        {
            string marker = Child(root, ".complete");
            if (!PlainDirectory(root) || !PlainFile(marker) || File.ReadAllText(marker).Trim() != build) return false;
            using (var sha = SHA256.Create())
            using (var reader = new StreamReader(resources.GetManifestResourceStream("payload-manifest"), Encoding.UTF8))
            {
                string line;
                int count = 0;
                while ((line = reader.ReadLine()) != null)
                {
                    string[] fields = line.Split('\t');
                    if (fields.Length != 3) return false;
                    string file = Child(root, fields[2]);
                    if (!PlainPath(root, file) || new FileInfo(file).Length != long.Parse(fields[1], CultureInfo.InvariantCulture)) return false;
                    using (var input = File.OpenRead(file))
                        if (!BitConverter.ToString(sha.ComputeHash(input)).Replace("-", "").Equals(fields[0], StringComparison.OrdinalIgnoreCase)) return false;
                    count++;
                }
                return count > 0;
            }
        }
        catch { return false; }
    }

    static bool PlainPath(string root, string file)
    {
        if (!PlainFile(file)) return false;
        for (string dir = Path.GetDirectoryName(file); !dir.Equals(root, StringComparison.OrdinalIgnoreCase); dir = Path.GetDirectoryName(dir))
            if (!PlainDirectory(dir)) return false;
        return true;
    }

    internal sealed class Version
    {
        public string Id, Path;
        public long Bytes;
        public DateTime Used;
        public bool Active, Valid, Rollback;
        public bool Removable { get { return Valid && !Active && !Rollback; } }
    }

    public List<Version> Inspect()
    {
        using (var catalog = new Lock(CatalogLock)) return InspectLocked();
    }

    List<Version> InspectLocked()
    {
        var rows = new List<Version>();
        if (!PlainDirectory(versions)) return rows;
        foreach (string dir in Directory.GetDirectories(versions))
        {
            string id = Path.GetFileName(dir);
            if (!Regex.IsMatch(id, "^[a-f0-9]{24}$") || !PlainDirectory(dir)) continue;
            string marker = Child(dir, ".complete"), used = Child(dir, ".last-used");
            var row = new Version { Id = id, Path = dir };
            try
            {
                row.Valid = PlainFile(marker) && File.ReadAllText(marker).Trim() == id &&
                    PlainPath(dir, Child(dir, "node.exe")) && PlainPath(dir, Child(dir, "server/index.ts")) &&
                    PlainPath(dir, Child(dir, "dist/index.html")) && PlainPath(dir, Child(dir, "tools/ngspice/Spice64/bin/ngspice_con.exe"));
                row.Used = File.GetLastWriteTimeUtc(PlainFile(used) ? used : marker);
                row.Bytes = TreeBytes(dir);
            }
            catch { row.Valid = false; }
            row.Active = id == build || IsInUse(id, dir);
            rows.Add(row);
        }
        rows.Sort((a,b) => b.Used.CompareTo(a.Used));
        var rollback = rows.Find(row => row.Id != build && row.Valid);
        if (rollback != null) rollback.Rollback = true;
        return rows;
    }

    public int RemoveOld(ICollection<string> approved)
    {
        int removed = 0;
        using (var catalog = new Lock(CatalogLock))
            foreach (var row in InspectLocked())
            {
                if (!approved.Contains(row.Id) || !row.Removable || IsInUse(row.Id, row.Path)) continue;
                string quarantine = row.Path + "-cleanup-" + Guid.NewGuid().ToString("N");
                try
                {
                    // Older launchers use a per-build extraction lock and predate leases.
                    using (var legacy = new Lock("Local\\SignalLab-Extract-" + row.Id))
                    {
                        if (IsInUse(row.Id, row.Path)) continue;
                        TreeBytes(row.Path); // Reject reparse points before moving or deleting.
                        // Probe access before the rename. Windows will reject renaming a parent while this handle is open.
                        using (File.Open(Child(row.Path, "node.exe"), FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
                        Directory.Move(row.Path, quarantine);
                    }
                    if (TryRemove(quarantine)) removed++;
                }
                catch (Exception error) { log("保留缓存 " + row.Id + "：" + error.Message); }
            }
        return removed;
    }

    bool IsInUse(string id, string directory)
    {
        string lease = LeasePath(id);
        try
        {
            if (File.Exists(lease))
            {
                if (!PlainFile(lease)) return true;
                using (File.Open(lease, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
            }
        }
        catch { return true; }
        string node = Child(directory, "node.exe");
        foreach (Process process in Process.GetProcessesByName("node"))
            using (process)
                try { if (process.MainModule.FileName.Equals(node, StringComparison.OrdinalIgnoreCase)) return true; }
                catch { }
        return false;
    }

    string LeasePath(string id) { return Child(versions, id + ".lease"); }

    bool TryRemove(string directory)
    {
        try
        {
            if (!Directory.Exists(directory)) return true;
            if (!Path.GetDirectoryName(Path.GetFullPath(directory)).Equals(versions, StringComparison.OrdinalIgnoreCase)) return false;
            TreeBytes(directory);
            Directory.Delete(directory, true);
            return true;
        }
        catch (Exception error) { log("保留缓存目录：" + error.Message); return false; }
    }

    static long TreeBytes(string directory)
    {
        if (!PlainDirectory(directory)) throw new IOException("缓存目录包含重解析点。");
        long total = 0;
        foreach (string file in Directory.GetFiles(directory))
        {
            if (!PlainFile(file)) throw new IOException("缓存文件包含重解析点。");
            total += new FileInfo(file).Length;
        }
        foreach (string subdir in Directory.GetDirectories(directory)) total += TreeBytes(subdir);
        return total;
    }

    static string Child(string root, string relative)
    {
        string path = Path.GetFullPath(Path.Combine(root, relative));
        if (!path.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new IOException("课程资源路径无效。");
        return path;
    }

    static bool PlainDirectory(string path) { return Directory.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0; }
    static bool PlainFile(string path) { return File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) == 0; }

    sealed class Lock : IDisposable
    {
        readonly Mutex mutex;
        public Lock(string name)
        {
            mutex = new Mutex(false, name);
            try { if (!mutex.WaitOne(TimeSpan.FromSeconds(20))) throw new IOException("课程缓存正忙，请稍后再试。"); }
            catch (AbandonedMutexException) { }
            catch { mutex.Dispose(); throw; }
        }
        public void Dispose() { mutex.ReleaseMutex(); mutex.Dispose(); }
    }
}
