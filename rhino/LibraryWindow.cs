using System;
using System.Linq;
using System.Windows.Forms;
using Rhino;
using Rhino.Commands;
namespace ObjectArchive;
public class AssetBrowser:Command{
 public override string EnglishName=>"AssetBrowser";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
 using var window=new Form{Text="OBJECT / ARCHIVE",Width=640,Height=560,StartPosition=FormStartPosition.CenterScreen};
 var search=new TextBox{Dock=DockStyle.Top,PlaceholderText="Search local Rhino models"};
 var list=new ListBox{Dock=DockStyle.Fill,DisplayMember="Name"};
 var insert=new Button{Text="Insert selected object",Dock=DockStyle.Bottom,Height=40};
 var refresh=new Button{Text="Refresh library",Dock=DockStyle.Bottom,Height=32};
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
