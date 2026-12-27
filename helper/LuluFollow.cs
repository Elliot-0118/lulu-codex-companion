using System;
using System.IO;
using System.Diagnostics;
using System.Threading;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
[assembly: AssemblyTitle("Lulu Codex Companion")]
[assembly: AssemblyDescription("噜噜跟随 Codex 启动和退出")]
[assembly: AssemblyVersion("1.3.12.0")]

// Windows login companion. It never launches Codex or reads chat records.
internal static class LuluFollow {
    static readonly string Dir = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Pet = Path.Combine(Dir, "Lulu.exe");
    static readonly int Session = Process.GetCurrentProcess().SessionId;
    const StringComparison CI = StringComparison.OrdinalIgnoreCase;
#if TEST
    const string Key = @"Local\LuluStarlight.TestFollow";
#else
    const string Key = @"Local\LuluStarlight.Follow";
#endif
    internal static bool Desktop(string image) {
        string name = Path.GetFileName(image);
        if (!name.Equals("Codex.exe",CI) && !name.Equals("ChatGPT.exe",CI)) return false;
        var folder = new DirectoryInfo(Path.GetDirectoryName(image));
        if (folder.Name.Equals("app",CI) && folder.Parent!=null) {
            string pkg = folder.Parent.Name;
            if (pkg.StartsWith("OpenAI.Codex_",CI) && pkg.EndsWith("__2p2nqsd0c76g0",CI)) return true;
        }
        return name.Equals("Codex.exe",CI) && File.Exists(Path.Combine(folder.FullName,"resources","app.asar")) && (folder.Name.Equals("Codex",CI) ||
            folder.Name.Equals("OpenAI Codex",CI) || folder.Name.Equals("OpenAI.Codex",CI));
    }
    static readonly string AliveKey=Key+".Alive."+BitConverter.ToString(
        System.Security.Cryptography.SHA256.Create().ComputeHash(System.Text.Encoding.UTF8.GetBytes(Dir.ToUpperInvariant()))).Replace("-","");
    [System.Runtime.InteropServices.DllImport("kernel32.dll",CharSet=System.Runtime.InteropServices.CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(IntPtr h,int flags,System.Text.StringBuilder path,ref int length);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern IntPtr OpenProcess(int rights,bool inherit,int pid);
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr h);
    static string Image(Process p) {
        var h=OpenProcess(0x1000,false,p.Id);
        if(h==IntPtr.Zero)return null;
        try{
            int n=2048;
            var buf=new System.Text.StringBuilder(n);
            return QueryFullProcessImageName(h,0,buf,ref n)?buf.ToString():null;
        } finally {CloseHandle(h);}
    }
    // A shelf or popup may be first in z-order. Only the pet owns shutdown.
    delegate bool WindowVisitor(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowVisitor visitor, IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int capacity);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool PostMessage(IntPtr window, uint msg, IntPtr w, IntPtr l);
    static void ClosePet(Process p) {
        uint expected=(uint)p.Id;
        var text=new StringBuilder(128);
        EnumWindows(delegate(IntPtr w, IntPtr unused) {
            uint id;
            if(GetWindowThreadProcessId(w,out id)==0 || id!=expected) return true;
            if(GetWindowText(w,text,text.Capacity)==0 || text.ToString()!="噜噜小伙伴") return true;
            if(GetClassName(w,text,text.Capacity)==0 || text.ToString()!="Chrome_WidgetWin_1") return true;
            if(!p.HasExited && GetWindowThreadProcessId(w,out id)!=0 && id==expected)
                PostMessage(w,0x0010,IntPtr.Zero,IntPtr.Zero); // WM_CLOSE, including during renderer recovery
            return false;
        },IntPtr.Zero);
    }
    static Process desktop;
    static bool Find(string name, bool pet, bool close) {
        bool found=false;
        var matches=Process.GetProcessesByName(name);
        try { foreach(var p in matches) {
            try {
                if(p.SessionId!=Session) continue;
                var image=Image(p);
                if(image==null)continue;
#if TEST
                if(!image.StartsWith(Dir,CI)) continue;
#endif
                if(pet ? !image.Equals(Pet,CI) : !Desktop(image)) continue;
                found=true;
                if(!close) { if(!pet)desktop=p;return true; }
                if(pet) ClosePet(p);
            } catch (InvalidOperationException) { }
              catch (System.ComponentModel.Win32Exception) { }
        }} finally {foreach(var p in matches)if(p!=desktop)p.Dispose();}
        return found;
    }
    static bool Running() {
        if(desktop!=null) {
            try { if(!desktop.HasExited)return true; } catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
            desktop.Dispose();desktop=null;
        }
        return Find("ChatGPT",false,false) || Find("Codex",false,false); }
    // Only arm over a visible part of our own pet with the primary button up.
    // Never acquire capture, install hooks or synthesize input.
    [StructLayout(LayoutKind.Sequential)] struct Point { public int x,y; }
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int left,top,right,bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Gui {
        public int size,flags;
        public IntPtr active,focus,capture,menu,move,caret;
        public Rect rc;
    }
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint id,ref Gui g);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out Rect r);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h,uint flag);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    static bool Hit(IntPtr hwnd,Point p) {
        Rect r;
        if(!GetWindowRect(hwnd,out r)||p.x<r.left||p.x>=r.right||p.y<r.top||p.y>=r.bottom)return false;
        if(GetAncestor(WindowFromPoint(p),2)!=hwnd)return false;
        var g=new Gui();g.size=Marshal.SizeOf(g);
        return GetGUIThreadInfo(0,ref g)&&(g.capture==IntPtr.Zero||GetAncestor(g.capture,2)==hwnd);
    }
    static int CheckGrip(string[] args) {
        uint id, window;
        if(!uint.TryParse(args[1],out id)||!uint.TryParse(args[2],out window))return 1;
        var hwnd=new IntPtr((long)window);
        try {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            using(var pet=Process.GetProcessById((int)id)) {
                if(pet.SessionId!=Session||!Pet.Equals(Image(pet),CI))return 1;
                var text=new StringBuilder(128);
                if(GetWindowText(hwnd,text,text.Capacity)==0||text.ToString()!="噜噜小伙伴")return 1;
                bool armed=false, held=false;
                int key=1, delay=0;
                var elapsed=new Stopwatch();
                var last=new Point();
                Console.WriteLine("ready");
                for(;;){
                    Thread.Sleep(delay);
                    uint owner;
                    if(GetWindowThreadProcessId(hwnd,out owner)==0||owner!=id||pet.HasExited)return 0;
                    Point p;
                    delay=32;
                    if(!IsWindowVisible(hwnd)||!GetCursorPos(out p)||elapsed.ElapsedMilliseconds>=30000){
                        if(held)Console.WriteLine("cancel");
                        held=armed=false;elapsed.Reset();continue;
                    }
                    if(!held){
                        if(!Hit(hwnd,p)){armed=false;continue;}
                        delay=8;
                        key=GetSystemMetrics(23)!=0?2:1;
                        if(GetAsyncKeyState(key)>=0){armed=true;continue;}
                        if(!armed)continue;
                        armed=false;held=true;elapsed.Restart();last=p;
                        Console.WriteLine("down {0} {1}",p.x,p.y);
                    }else if(GetAsyncKeyState(key)>=0){
                        held=false;elapsed.Reset();
                        Console.WriteLine("up");
                        armed=Hit(hwnd,p);delay=8;
                    }else{
                        delay=8;
                        if(p.x!=last.x||p.y!=last.y){
                            last=p;
                            Console.WriteLine("move {0} {1}",p.x,p.y);
                        }
                    }
                }
            }
        }catch(Exception){return 2;}
    }
    static int Main(string[] args) {
        if(args.Length==3 && args[0]=="--grip")return CheckGrip(args);
        if(args.Length!=1) return 1;
        if(args[0]=="--probe") return Running()?0:2;
        if(args[0]=="--alive") {
            EventWaitHandle ready;
            if(!EventWaitHandle.TryOpenExisting(AliveKey,out ready))return 2;
            using(ready)return ready.WaitOne(0)?0:2;
        }
        if(args[0]=="--stop") {
            EventWaitHandle ev;
            if(EventWaitHandle.TryOpenExisting(Key+".Stop",out ev)) using(ev)ev.Set();
            Mutex owner;
            if(Mutex.TryOpenExisting(Key+".Owner",out owner))using(owner){
                try {if(!owner.WaitOne(4000))return 3;}catch(AbandonedMutexException){}
                owner.ReleaseMutex();
            }
            return 0;
        }
        if(args[0]!="--watch" || !File.Exists(Pet)) return 1;
        bool first;
        using(var mutex=new Mutex(true,Key+".Owner",out first)) {
            if(!first) return 0;
            using(var stop=new EventWaitHandle(false,EventResetMode.ManualReset,Key+".Stop"))
            using(var alive=new EventWaitHandle(true,EventResetMode.ManualReset,AliveKey)) {
                alive.Set();
                bool active=false;
                int misses=0,closeRetries=0;
                do {
                    try {
                        if(Running()) {
                            misses=0;closeRetries=0;
                            if(!active) {
                                if(!Find("Lulu",true,false))
                                    using(Process.Start(new ProcessStartInfo(Pet) {WorkingDirectory=Dir,UseShellExecute=false})) {}
                                active=true; // A manual exit lasts until the next desktop session.
                            }
                        } else {
                            if(active && ++misses>=2) {
                                active=false;
                                closeRetries=4;
                            }
                            if(closeRetries>0) {
                                closeRetries--;
                                if(!Find("Lulu",true,true)) closeRetries=0;
                            }
                        }
                    } catch(System.ComponentModel.Win32Exception) { }
                      catch(InvalidOperationException) { }
                } while(!stop.WaitOne(1800));
                alive.Reset();
            }
        }
        return 0;
    }
}
