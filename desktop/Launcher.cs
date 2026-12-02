using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
class Launcher {
 [STAThread] static void Main() {
  try {
   string root=AppDomain.CurrentDomain.BaseDirectory;
   string exe=Path.Combine(root,"runtime","electron","试卷工坊.exe");
   if(!File.Exists(exe))throw new FileNotFoundException("请完整解压软件文件夹后再启动，不能只复制启动程序。",exe);
   Process.Start(new ProcessStartInfo(exe){WorkingDirectory=root,UseShellExecute=true});
  } catch(Exception e) { MessageBox.Show(e.Message,"试卷工坊未能启动",MessageBoxButtons.OK,MessageBoxIcon.Information); }
 }
}
