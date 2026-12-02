using System;
using System.Linq;
using System.Drawing;
using System.Windows.Forms;
using Rhino;
using Rhino.Commands;
namespace ObjectArchive;
public class AssetBrowser:Command{
 public override string EnglishName=>"AssetBrowser";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
 using var window=new Form{Text="OBJECT / ARCHIVE",Width=760,Height=600,BackColor=Color.White,ForeColor=Color.FromArgb(32,33,31),Font=new Font("Segoe UI",10),Padding=new Padding(24),StartPosition=FormStartPosition.CenterScreen};
 var search=new TextBox{Dock=DockStyle.Top,PlaceholderText="Search local Rhino models"};
 var list=new ListBox{Dock=DockStyle.Fill,BorderStyle=BorderStyle.FixedSingle,BackColor=Color.FromArgb(243,243,241),DisplayMember="Name"};
 var insert=new Button{Text="Insert selected object",Dock=DockStyle.Bottom,Height=44,FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(32,33,31),ForeColor=Color.White};
 var refresh=new Button{Text="Refresh library",Dock=DockStyle.Bottom,Height=36,FlatStyle=FlatStyle.Flat,BackColor=Color.White};
 var rows=Library.Models().Select(x=>new Row(x.Name,x.Path)).ToArray();
 void Filter(){list.DataSource=rows.Where(x=>x.Name.Contains(search.Text,StringComparison.OrdinalIgnoreCase)).ToArray();}
 search.TextChanged+=(_,_)=>Filter();refresh.Click+=(_,_)=>{rows=Library.Models().Select(x=>new Row(x.Name,x.Path)).ToArray();Filter();};
 Row? chosen=null;insert.Click+=(_,_)=>{if(list.SelectedItem is Row r){chosen=r;window.DialogResult=DialogResult.OK;}};list.DoubleClick+=(_,_)=>insert.PerformClick();
 window.Controls.Add(list);window.Controls.Add(refresh);window.Controls.Add(insert);window.Controls.Add(search);Filter();
 if(window.ShowDialog()!=DialogResult.OK||chosen==null)return Result.Cancel;
 return AssetInsert.InsertFile(doc,chosen.Path,chosen.Name);
 }
 private record Row(string Name,string Path);
}
