using System;
using System.IO;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
public static class Emblem
{
    public static Bitmap Draw(int size)
    {
        Bitmap image = new Bitmap(size,size,PixelFormat.Format32bppArgb);
        using (Graphics g=Graphics.FromImage(image))
        using (GraphicsPath body=new GraphicsPath())
        using (LinearGradientBrush grad=new LinearGradientBrush(new Point(1,1),new Point(28,46),Color.FromArgb(20,182,150),Color.FromArgb(1,101,84)))
        using (SolidBrush light=new SolidBrush(Color.FromArgb(65,198,169)))
        using (Pen pen=new Pen(Color.White,4.8f))
        {
            g.SmoothingMode=SmoothingMode.AntiAlias;
            g.ScaleTransform(size/46f,size/46f);
            g.TranslateTransform(2,0);
            body.AddLine(21,1,39,7);
            body.AddLine(39,7,39,22);
            body.AddBezier(39f,22f,38.33f,31.33f,32.33f,39f,21f,45f);
            body.AddBezier(21f,45f,9.67f,39f,3.67f,31.33f,3f,22f);
            body.AddLine(3,22,3,7);
            body.CloseFigure();
            g.FillPath(grad,body);
            g.FillPolygon(light,new Point[]{new Point(3,7),new Point(21,15),new Point(39,7),new Point(21,1)});
            pen.LineJoin=LineJoin.Round;
            pen.StartCap=pen.EndCap=LineCap.Round;
            g.DrawLines(pen,new PointF[]{new PointF(11.6f,22),new PointF(17.9f,28.5f),new PointF(30.9f,15.5f)});
        }
        return image;
    }
    public static void Build(string path)
    {
        int[] sizes={16,24,32,48,64,128,256};
        using(BinaryWriter b=new BinaryWriter(File.Create(path)))
        {
            b.Write(0x10000);
            b.Write((ushort)sizes.Length);
            byte[][] parts=new byte[sizes.Length][];
            int offset=6+16*sizes.Length;
            for(int i=0;i<sizes.Length;i++)
            {
                int side=sizes[i];
                using(Bitmap icon=Draw(side))
                using(MemoryStream png=new MemoryStream())
                {
                    icon.Save(png, ImageFormat.Png);
                    parts[i]=png.ToArray();
                }
                b.Write((byte)(side%256));b.Write((byte)(side%256));b.Write((ushort)0);
                b.Write((ushort)1);b.Write((ushort)32);
                b.Write(parts[i].Length);b.Write(offset);offset+=parts[i].Length;
            }
            foreach(byte[] data in parts)b.Write(data);
        }
    }
}
