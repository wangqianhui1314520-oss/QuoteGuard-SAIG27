using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Reflection;
[assembly:AssemblyTitle("报价卫士")]
[assembly:AssemblyProduct("QuoteGuard")]
[assembly:AssemblyVersion("1.2.0.0")]
internal sealed class Studio:Form
{
    [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();
    static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    static readonly Color Brand=Color.FromArgb(8,124,107), Ink=Color.FromArgb(22,47,55), Sub=Color.FromArgb(81,105,112), Pale=Color.FromArgb(239,247,245);
    static string Url,Port;
    static Process owned;
    static object gate=new object();
    static bool stopping;
    Button launch,judge;
    Label status,detail;
    System.Windows.Forms.Timer pulse=new System.Windows.Forms.Timer();
    static bool Ready()
    {
        try {
            HttpWebRequest req=(HttpWebRequest)WebRequest.Create(Url+"/api/health");
            req.Proxy=null;req.AllowAutoRedirect=false;req.Timeout=850;req.ReadWriteTimeout=850;req.KeepAlive=false;
            using(HttpWebResponse resp=(HttpWebResponse)req.GetResponse())
            using(StreamReader reader=new StreamReader(resp.GetResponseStream()))
            {
                if(resp.StatusCode!=HttpStatusCode.OK || resp.ContentLength>256)return false;
                char[] b=new char[256];
                int n=reader.ReadBlock(b,0,b.Length);
                return new String(b,0,n)=="{\"ok\":true,\"app\":\"QuoteGuard\"}";
            }
        } catch {return false;}
    }
    static string StartService()
    {
        if(Ready())return null;
        string node=Path.Combine(Home,@"runtime\node.exe");
        if(!File.Exists(node)||!File.Exists(Path.Combine(Home,"server.mjs"))||!File.Exists(Path.Combine(Home,@"dist\index.html")))
            return "请先完整解压软件包，保留程序、服务和运行环境。";
        // Private inherited pipe: EOF when this launcher exits. Do not signal a shared server.
        const string run="import {createApp} from './server.mjs';const s=createApp();s.once('error',()=>process.exit(2));s.listen(Number(process.env.PORT),'127.0.0.1');process.stdin.on('end',()=>s.close(()=>process.exit(0)));process.stdin.resume();";
        ProcessStartInfo info=new ProcessStartInfo(node,"--input-type=module --eval \""+run+"\"");
        info.WorkingDirectory=Home;info.UseShellExecute=false;info.RedirectStandardInput=true;
        info.CreateNoWindow=true;info.WindowStyle=ProcessWindowStyle.Hidden;
        info.EnvironmentVariables["PORT"]=Port;
        try {
            lock(gate) {
                if(stopping)return "已取消启动。";
                owned=Process.Start(info);
            }
            for(int i=0;i<32;i++){
                Thread.Sleep(160);
                if(Ready())return null;
                if(owned.HasExited)break;
            }
            return "请检查端口 "+Port+" 是否被占用，以及本机数据目录的写入权限。";
        } catch {return "启动失败，请检查运行环境与文件权限。";}
    }
    static void StopService()
    {
        lock(gate) {
            stopping=true;
            if(owned==null)return;
            try {
                if(!owned.HasExited){
                    owned.StandardInput.Close();
                    if(!owned.WaitForExit(5000) && !owned.HasExited)owned.Kill();
                }
            } catch {} finally {owned.Dispose();}
        }
    }
    static bool IsOwner(){return owned!=null&&!owned.HasExited;}
    Label Caption(string text,int x,int y,int w,int h,float size,Color color,bool bold){
        Label l=new Label{Text=text,Left=x,Top=y,Width=w,Height=h,Font=new Font("Microsoft YaHei UI",size,bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel),ForeColor=color,AutoSize=false,TextAlign=ContentAlignment.MiddleLeft};
        Controls.Add(l);return l;
    }
    Button ActionButton(string name,int x,int y,int w,bool primary,EventHandler cb){
        Button b=new Button{Text=name,Left=x,Top=y,Width=w,Height=42,ForeColor=primary?Color.White:Ink,BackColor=primary?Brand:Pale,FlatStyle=FlatStyle.Flat,Font=new Font("Microsoft YaHei UI",14,FontStyle.Bold,GraphicsUnit.Pixel),Cursor=Cursors.Hand};
        b.FlatAppearance.BorderSize=0;b.Click+=cb;Controls.Add(b);return b;
    }
    void Open(string target) {
        try { Process.Start(new ProcessStartInfo(target){UseShellExecute=true}); }
        catch {MessageBox.Show(this,"请手动打开："+target,"报价卫士",MessageBoxButtons.OK,MessageBoxIcon.Information);}
    }
    void Running(bool live){
        launch.Enabled=judge.Enabled=live;status.ForeColor=live?Brand:Color.FromArgb(174,78,37);
        status.Text=live?"●   工作台已就绪":"●   连接已中断";
        detail.Text=live?(IsOwner()?"保留此窗口即可使用。退出前请确认报价已保存。":"已连接现有服务。退出此窗口不会中断原服务。"):"请确认报价已保存，关闭此窗口后重新启动。";
    }
    Studio()
    {
        SuspendLayout();
        Text="报价卫士  ·  QuoteGuard 1.2.0"; Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleDimensions=new SizeF(96F,96F);AutoScaleMode=AutoScaleMode.Dpi;
        StartPosition=FormStartPosition.CenterScreen;
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;
        ClientSize=new Size(468,276);BackColor=Color.White;
        Controls.Add(new PictureBox{Left=24,Top=22,Width=47,Height=47,SizeMode=PictureBoxSizeMode.Zoom,Image=Emblem.Draw(128)});
        Caption("报价卫士",78,15,124,34,22,Ink,true);
        Caption("QuoteGuard 1.2.0   /   企业本机服务",79,46,306,22,13,Sub,false);
        status=Caption("●   正在启动…",286,25,158,36,14,Brand,true);
        status.TextAlign=ContentAlignment.MiddleRight;
        Label endpoint=Caption("  "+Url,26,88,416,40,15,Ink,true);endpoint.BackColor=Pale;
        detail=Caption("正在检查本机服务，请稍候。",26,132,420,56,13,Sub,false);
        launch=ActionButton("打开工作台",26,205,116,true,delegate{Open(Url);});launch.Enabled=false;
        judge=ActionButton("评委体验",150,205,96,false,delegate{Open(Url+"/#judge");});judge.Enabled=false;
        ActionButton("交付资料",254,205,96,false,delegate{Open(Path.Combine(Home,"交付资料"));});
        ActionButton("安全退出",358,205,84,false,delegate{Close();});
        pulse.Interval=5500;
        pulse.Tick+=async delegate{pulse.Stop();bool ready=await Task.Run(new Func<bool>(Ready));if(!IsDisposed){Running(ready);pulse.Start();}};
        Shown+=async delegate{
            string error=await Task.Run(new Func<string>(StartService));if(IsDisposed)return;
            Running(error==null);
            if(error==null){pulse.Start();Open(Url);}
            else {status.Text="●   未启动";detail.Text=error;}
        };
        FormClosed+=delegate{pulse.Dispose();};
        ResumeLayout();
    }
    [STAThread] static int Main(string[] args){
        bool smoke=Array.IndexOf(args,"--smoke-test")>=0;
        int p;string raw=Environment.GetEnvironmentVariable("PORT")??"3727";
        if(!Int32.TryParse(raw,out p)||p<1||p>65535){if(!smoke)MessageBox.Show("请检查 PORT 端口设置。","报价卫士");return 1;}
        Port=p.ToString();Url="http://127.0.0.1:"+Port;
        try{
            SetProcessDPIAware();Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
            using(Studio panel=new Studio()){
                if(smoke)return StartService()==null?0:2;
                Application.Run(panel);
            }
            return 0;
        }finally{StopService();}
    }
}
