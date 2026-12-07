using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Windows.Forms;
using System.Collections.Generic;
using Rhino;
using Rhino.Commands;
using Rhino.Geometry;
using Rhino.FileIO;
namespace AssetLibraryRhino;
internal static class AssetThumbnail {
 public static Bitmap Create(string path) {
  string cache=Path.Combine(Path.GetDirectoryName(path)!,"archive-preview-v1.png");
  if(File.Exists(cache)&&File.GetLastWriteTimeUtc(cache)>=File.GetLastWriteTimeUtc(path)){
   try{using var saved=Image.FromFile(cache);return new Bitmap(saved);}catch{}
  }
  var bitmap=new Bitmap(320,240);
  using var graphics=Graphics.FromImage(bitmap);
  graphics.Clear(Color.FromArgb(243,243,241));
  graphics.SmoothingMode=System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
  try{
   using var file=File3dm.Read(path);
   if(file==null)throw new IOException("Cannot read model");
   var triangles=new List<(Point3d A,Point3d B,Point3d C)>();
   void AddMesh(Mesh mesh){
    foreach(var face in mesh.Faces){
     Point3d a=mesh.Vertices[face.A],b=mesh.Vertices[face.B],c=mesh.Vertices[face.C];
     triangles.Add((a,b,c));
     if(face.IsQuad)triangles.Add((a,c,mesh.Vertices[face.D]));
    }
   }
   foreach(var obj in file.Objects){
    if(obj.Attributes.IsInstanceDefinitionObject)continue;
    if(obj.Geometry is Mesh mesh)AddMesh(mesh);
    else if(obj.Geometry is Brep brep){foreach(var m in Mesh.CreateFromBrep(brep,MeshingParameters.FastRenderMesh)??Array.Empty<Mesh>()){using(m)AddMesh(m);}}
    else if(obj.Geometry is Extrusion extrusion){using var b=extrusion.ToBrep();foreach(var m in Mesh.CreateFromBrep(b,MeshingParameters.FastRenderMesh)??Array.Empty<Mesh>()){using(m)AddMesh(m);}}
   }
   if(triangles.Count==0)throw new InvalidOperationException("No supported preview geometry");
   (double X,double Y,double Z) Project(Point3d p)=>( (p.X+p.Y)*.70710678,(p.X-p.Y)*.40824829-p.Z*.81649658,(p.X-p.Y+p.Z)*.57735027);
   var points=triangles.SelectMany(t=>new[]{Project(t.A),Project(t.B),Project(t.C)}).ToArray();
   double minX=points.Min(p=>p.X),maxX=points.Max(p=>p.X),minY=points.Min(p=>p.Y),maxY=points.Max(p=>p.Y);
   double scale=Math.Min(276/Math.Max(maxX-minX,1e-9),196/Math.Max(maxY-minY,1e-9));
   PointF Screen(Point3d p){var q=Project(p);return new PointF((float)(160+(q.X-(minX+maxX)/2)*scale),(float)(120+(q.Y-(minY+maxY)/2)*scale));}
   foreach(var t in triangles.OrderBy(t=>Project(t.A).Z+Project(t.B).Z+Project(t.C).Z)){
    var n=Vector3d.CrossProduct(t.B-t.A,t.C-t.A);n.Unitize();
    int shade=(int)(155+75*Math.Abs(n.X*.35-n.Y*.45+n.Z*.82));
    shade=Math.Clamp(shade,0,255);
    using var brush=new SolidBrush(Color.FromArgb(shade,shade,Math.Max(0,shade-5)));
    graphics.FillPolygon(brush,new[]{Screen(t.A),Screen(t.B),Screen(t.C)});
   }
   try{bitmap.Save(cache,System.Drawing.Imaging.ImageFormat.Png);}catch{}
  }catch{using var font=new Font("Segoe UI",11);using var brush=new SolidBrush(Color.DimGray);graphics.DrawString("Preview unavailable",font,brush,75,110);}
  return bitmap;
 }
}
public class AssetBrowser:Command{
 public override string EnglishName=>"AssetBrowser";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
 using var window=new Form{Text="OBJECT / ARCHIVE",Width=1100,Height=760,MinimumSize=new Size(650,450),BackColor=Color.White,ForeColor=Color.FromArgb(32,33,31),Font=new Font("Segoe UI",10),Padding=new Padding(24),StartPosition=FormStartPosition.CenterScreen};
 using var images=new ImageList{ImageSize=new Size(160,120),ColorDepth=ColorDepth.Depth32Bit};
 var search=new TextBox{Dock=DockStyle.Top,PlaceholderText="Search local Rhino models"};
 var list=new ListView{Dock=DockStyle.Fill,View=View.LargeIcon,LargeImageList=images,MultiSelect=false,HideSelection=false,BorderStyle=BorderStyle.None,BackColor=Color.White};
 var preview=new PictureBox{Dock=DockStyle.Right,Width=320,SizeMode=PictureBoxSizeMode.Zoom,BackColor=Color.FromArgb(243,243,241)};
 var insert=new Button{Text="Insert selected object",Dock=DockStyle.Bottom,Height=44,FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(32,33,31),ForeColor=Color.White,Enabled=false};
 var refresh=new Button{Text="Refresh library",Dock=DockStyle.Bottom,Height=36,FlatStyle=FlatStyle.Flat};
 var folder=new Button{Text="Choose library folder",Dock=DockStyle.Bottom,Height=36,FlatStyle=FlatStyle.Flat};
 var status=new Label{Dock=DockStyle.Bottom,Height=36,AutoEllipsis=true};
 var rows=Array.Empty<Row>();
 void ClearPreview(){var old=preview.Image;preview.Image=null;old?.Dispose();insert.Enabled=false;}
 void Filter(){ClearPreview();list.BeginUpdate();try{list.Items.Clear();foreach(var row in rows.Where(x=>x.Name.Contains(search.Text,StringComparison.OrdinalIgnoreCase))){list.Items.Add(new ListViewItem(row.Name,row.Index){Tag=row});}status.Text=list.Items.Count+" objects | "+Library.Folder;}finally{list.EndUpdate();}}
 void Reload(){ClearPreview();list.Items.Clear();images.Images.Clear();try{rows=Library.Models().OrderBy(x=>x.Name).Select((x,i)=>{using var thumb=AssetThumbnail.Create(x.Path);images.Images.Add(new Bitmap(thumb));return new Row(x.Name,x.Path,i);}).ToArray();}catch(Exception e){rows=Array.Empty<Row>();RhinoApp.WriteLine(e.Message);}Filter();}
 search.TextChanged+=(_,_)=>Filter();refresh.Click+=(_,_)=>Reload();
 folder.Click+=(_,_)=>{using var dialog=new FolderBrowserDialog{SelectedPath=Library.Folder};if(dialog.ShowDialog(window)==DialogResult.OK){Library.Set(dialog.SelectedPath);Reload();}};
 list.SelectedIndexChanged+=(_,_)=>{ClearPreview();if(list.SelectedItems.Count==1&&list.SelectedItems[0].Tag is Row r){preview.Image=AssetThumbnail.Create(r.Path);insert.Enabled=true;}};
 Row? chosen=null;insert.Click+=(_,_)=>{if(list.SelectedItems.Count==1&&list.SelectedItems[0].Tag is Row r){chosen=r;window.DialogResult=DialogResult.OK;}};list.DoubleClick+=(_,_)=>insert.PerformClick();
 window.Controls.Add(list);window.Controls.Add(preview);window.Controls.Add(status);window.Controls.Add(folder);window.Controls.Add(refresh);window.Controls.Add(insert);window.Controls.Add(search);Reload();
 var result=window.ShowDialog();ClearPreview();
 if(result!=DialogResult.OK||chosen==null)return Result.Cancel;
 return AssetInsert.InsertFile(doc,chosen.Path,chosen.Name);
 }
 private record Row(string Name,string Path,int Index);
}
