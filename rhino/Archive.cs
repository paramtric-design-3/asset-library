using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Text.Json;
using Rhino;
using Rhino.Commands;
using Rhino.Input;
using Rhino.Input.Custom;
using Rhino.Geometry;
using Rhino.DocObjects;
using Rhino.PlugIns;
using System.Runtime.InteropServices;
// Rhino reads the plug-in id from the assembly's Guid attribute, not from the class. Without it the
// plug-in has no id and Rhino fails with a null reference while loading it. Same id as the class.
[assembly: Guid("A2D8C0E4-0E8A-4E63-9B29-4FBC3F2B51C1")]
namespace AssetLibraryRhino;
[Guid("A2D8C0E4-0E8A-4E63-9B29-4FBC3F2B51C1")]
public class AssetLibraryPlugin:PlugIn {
 // Loaded with Rhino, so tools started from the desktop app are picked up without running a command first.
 public override PlugInLoadTime LoadTime=>PlugInLoadTime.AtStartup;
 /// <summary>Never fails: without the tool queue the commands still work, so a problem is only reported on the command line.</summary>
 /// <summary>Kept alive for as long as the plug-in is loaded; Rhino only holds a weak reference.</summary>
 AssetDropTarget? dropTarget;
 protected override LoadReturnCode OnLoad(ref string errorMessage){
  try{ToolQueue.Start();}
  catch(Exception e){try{RhinoApp.WriteLine("Asset Library: tools kunnen niet worden ontvangen. "+e.Message);}catch{}}
  // Objects dragged from the app onto a view are placed as a block at the cursor.
  try{dropTarget=new AssetDropTarget();}
  catch(Exception e){try{RhinoApp.WriteLine("Asset Library: slepen vanuit de app werkt niet. "+e.Message);}catch{}}
  return LoadReturnCode.Success;
 }
 protected override void OnShutdown(){try{ToolQueue.Stop();}catch{}base.OnShutdown();}
}
internal static class Library {
 static string LocalData => System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData);
 /// <summary>Settings and the tool request folder, shared with the desktop app.</summary>
 public static string DataFolder => Path.Combine(LocalData,"AssetLibrary");
 /// <summary>The folder used before the rename to Asset Library.</summary>
 static string LegacyFolder => Path.Combine(LocalData,"ObjectArchive");
 static string Config => Path.Combine(DataFolder,"rhino-library.txt");
 /// <summary>
 /// Moves the library setting from the old ObjectArchive folder and removes that folder, so the desktop app
 /// stops sending tool requests there. Requests still waiting in it are moved to the new request folder.
 /// </summary>
 public static void MigrateLegacyFolder(){
  try{
   if(!Directory.Exists(LegacyFolder))return;
   Directory.CreateDirectory(DataFolder);
   var oldConfig=Path.Combine(LegacyFolder,"rhino-library.txt");
   if(File.Exists(oldConfig)&&!File.Exists(Config))File.Copy(oldConfig,Config);
   var oldQueue=Path.Combine(LegacyFolder,"rhino-tools");
   if(Directory.Exists(oldQueue)){
    var queue=Path.Combine(DataFolder,"rhino-tools");Directory.CreateDirectory(queue);
    foreach(var request in Directory.EnumerateFiles(oldQueue,"*.request")){var target=Path.Combine(queue,Path.GetFileName(request));if(!File.Exists(target))File.Move(request,target);}
   }
   Directory.Delete(LegacyFolder,true);
  }catch(Exception e){RhinoApp.WriteLine("Asset Library: oude instellingen niet overgezet. "+e.Message);}
 }
 /// <summary>The library folder the desktop app writes at every start, so Rhino and the app show the same library.</summary>
 static string Shared => Path.Combine(DataFolder,"library.txt");
 /// <summary>The app's library folder; the plugin's own setting only when the app has not run yet.</summary>
 public static string Folder => File.Exists(Shared)?File.ReadAllText(Shared).Trim():File.Exists(Config)?File.ReadAllText(Config).Trim():"";
 public static void Set(string folder){Directory.CreateDirectory(DataFolder);File.WriteAllText(Config,folder);File.WriteAllText(Shared,folder);}
 public static string ReadableName(string name,string id){var clean=new string(name.Select(c=>c<128&&(char.IsLetterOrDigit(c)||c=='-'||c=='_'||c==' ')?c:'_').Take(80).ToArray()).Trim();return (clean.Length==0?"Asset":clean)+" - "+id.Substring(6,12);}
 /// <summary>
 /// Every Rhino model of the library: the .3dm files under 3D objecten (named by the file, or by "naam" in the JSON file
 /// next to it), and models in the old layout (a folder with model.3dm and metadata.json) until Bibliotheek opschonen has run.
 /// </summary>
 public static IEnumerable<(string Name,string Path)> Models(){
 if(!Directory.Exists(Folder))yield break;
 var objects=Path.Combine(Folder,"3D objecten");
 if(Directory.Exists(objects)){
  IEnumerable<string> files;try{files=Directory.EnumerateFiles(objects,"*.3dm",SearchOption.AllDirectories).ToList();}catch{files=Array.Empty<string>();}
  foreach(var model in files){
   string name=Path.GetFileNameWithoutExtension(model);
   var sidecar=Path.ChangeExtension(model,".json");
   if(File.Exists(sidecar)){try{using var json=JsonDocument.Parse(File.ReadAllText(sidecar));if(json.RootElement.TryGetProperty("naam",out var n)&&n.GetString() is string s&&s.Trim().Length>0)name=s.Trim();}catch{}}
   yield return (name,model);
  }
 }
 foreach(var dir in Directory.EnumerateDirectories(Folder)){
 var model=Path.Combine(dir,"model.3dm");if(!File.Exists(model)||!File.Exists(Path.Combine(dir,"metadata.json")))continue;
 string name=Path.GetFileName(dir);
 try{using var json=JsonDocument.Parse(File.ReadAllText(Path.Combine(dir,"metadata.json")));var id=json.RootElement.GetProperty("id").GetString();if(id==null||id.Length!=70||!id.StartsWith("local-")||!id.Substring(6).All(Uri.IsHexDigit)||(Path.GetFileName(dir)!=id&&!Path.GetFileName(dir).EndsWith(" - "+id.Substring(6,12),StringComparison.Ordinal)))continue;name=json.RootElement.GetProperty("name").GetString()??name;}catch{continue;}
 yield return (name,model);
 }}
 public static void List(string query){foreach(var item in Models().Where(x=>x.Name.Contains(query,StringComparison.OrdinalIgnoreCase)))RhinoApp.WriteLine("{0}: {1}",item.Name,item.Path);}
}
public class AssetSettings:Command{
 public override string EnglishName=>"AssetSettings";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){string folder=Library.Folder;if(RhinoGet.GetString("Absolute library folder",false,ref folder)!=Result.Success)return Result.Cancel;if(!Path.IsPathFullyQualified(folder)||!Directory.Exists(folder))return Result.Failure;Library.Set(folder);return Result.Success;}
}
public class AssetLibrary:Command{
 public override string EnglishName=>"AssetLibrary";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){if(!Directory.Exists(Library.Folder)){RhinoApp.WriteLine("Run AssetSettings first.");return Result.Failure;}System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(Library.Folder){UseShellExecute=true});return Result.Success;}
}
public class AssetSearch:Command{
 public override string EnglishName=>"AssetSearch";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){string q="";if(RhinoGet.GetString("Search model name",true,ref q)!=Result.Success)return Result.Cancel;Library.List(q);return Result.Success;}
}
public class AssetUpdate:Command{
 public override string EnglishName=>"AssetUpdate";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){Library.List("");return Result.Success;}
}
public class AssetInsert:Command{
 public override string EnglishName=>"AssetInsert";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
 string q="";if(RhinoGet.GetString("Search exact or partial model name",false,ref q)!=Result.Success)return Result.Cancel;
 var matches=Library.Models().Where(x=>x.Name.Contains(q,StringComparison.OrdinalIgnoreCase)).ToArray();
 if(matches.Length!=1){Library.List(q);RhinoApp.WriteLine("Select a unique name.");return Result.Failure;}
 return InsertFile(doc,matches[0].Path,matches[0].Name);
 }
 internal static Result InsertFile(RhinoDoc doc,string path,string name){
 using var file=Rhino.FileIO.File3dm.Read(path);if(file==null)return Result.Failure;
 if(file.Settings.ModelUnitSystem==UnitSystem.None||doc.ModelUnitSystem==UnitSystem.None){RhinoApp.WriteLine("Explicit model units required.");return Result.Failure;}
 double scale=RhinoMath.UnitScale(file.Settings.ModelUnitSystem,doc.ModelUnitSystem);
 var geometry=new List<GeometryBase>();var attrs=new List<ObjectAttributes>();
 foreach(var obj in file.Objects){if(obj.Geometry is InstanceReferenceGeometry){RhinoApp.WriteLine("Nested blocks not supported in this prototype.");return Result.Failure;}if(obj.Attributes.IsInstanceDefinitionObject)continue;var g=obj.Geometry.Duplicate();if(g==null||!g.IsValid||!g.Transform(Transform.Scale(Point3d.Origin,scale)))return Result.Failure;geometry.Add(g);attrs.Add(new ObjectAttributes{LayerIndex=doc.Layers.CurrentLayerIndex,ColorSource=ObjectColorSource.ColorFromObject,ObjectColor=obj.Attributes.ObjectColor});}
 if(geometry.Count==0)return Result.Failure;
 if(RhinoGet.GetPoint("Insertion point",false,out Point3d point)!=Result.Success)return Result.Cancel;
 uint undo=doc.BeginUndoRecord("Insert archive asset");try{int index=doc.InstanceDefinitions.Add("Archive_"+Guid.NewGuid().ToString("N"),name,Point3d.Origin,geometry,attrs);if(index<0)return Result.Failure;var id=doc.Objects.AddInstanceObject(index,Transform.Translation(point-Point3d.Origin));if(id==Guid.Empty)return Result.Failure;doc.Views.Redraw();return Result.Success;}finally{doc.EndUndoRecord(undo);}
 }
}

public class AssetMigrateFolders:Command{
 public override string EnglishName=>"AssetMigrateFolders";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
 if(!Directory.Exists(Library.Folder))return Result.Failure;
 string confirm="";if(RhinoGet.GetString("Close desktop app and pause sync; type MIGRATE to rename legacy asset folders",false,ref confirm)!=Result.Success||confirm!="MIGRATE")return Result.Cancel;
 int moved=0,skipped=0;
 foreach(var dir in Directory.GetDirectories(Library.Folder,"local-*")){
 try{if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0){skipped++;continue;}using var j=JsonDocument.Parse(File.ReadAllText(Path.Combine(dir,"metadata.json")));var id=j.RootElement.GetProperty("id").GetString();var name=j.RootElement.GetProperty("name").GetString();if(id==null||name==null||id!=Path.GetFileName(dir)||id.Length!=70||!id.Substring(6).All(Uri.IsHexDigit)||(!File.Exists(Path.Combine(dir,"model.3dm"))&&!File.Exists(Path.Combine(dir,"model.obj")))){skipped++;continue;}
 var target=Path.Combine(Library.Folder,Library.ReadableName(name,id));if(Directory.Exists(target)||File.Exists(target)){skipped++;continue;}Directory.Move(dir,target);moved++;
 }catch(Exception e){skipped++;RhinoApp.WriteLine(e.Message);}
 }
 RhinoApp.WriteLine("Renamed "+moved+" folders; skipped "+skipped+".");return Result.Success;
 }
}
