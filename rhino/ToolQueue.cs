using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using Rhino;
using Rhino.Commands;
using Rhino.Input;
namespace AssetLibraryRhino;

/// <summary>
/// Starts tools from the Asset Library desktop app. The app writes a small request file to
/// %LOCALAPPDATA%\AssetLibrary\rhino-tools; this watcher opens the Grasshopper definition or runs the script.
/// listener.json tells the app that a Rhino with this plugin is running.
/// </summary>
internal static class ToolQueue {
 public static string Folder=>Path.Combine(Library.DataFolder,"rhino-tools");
 static string Listener=>Path.Combine(Folder,"listener.json");
 static FileSystemWatcher? watcher;
 /// <summary>Requests older than this were meant for an earlier session and are dropped.</summary>
 static readonly TimeSpan MaxAge=TimeSpan.FromMinutes(3);

 public static void Start(){
  try{
   Library.MigrateLegacyFolder();
   Directory.CreateDirectory(Folder);
   File.WriteAllText(Listener,JsonSerializer.Serialize(new{pid=Environment.ProcessId}));
   watcher=new FileSystemWatcher(Folder,"*.request"){NotifyFilter=NotifyFilters.FileName|NotifyFilters.LastWrite};
   watcher.Created+=(_,e)=>Schedule(e.FullPath);
   watcher.Renamed+=(_,e)=>Schedule(e.FullPath);
   watcher.EnableRaisingEvents=true;
   // A request written while Rhino was starting is handled once Rhino is idle.
   RhinoApp.Idle+=OnFirstIdle;
  }catch(Exception e){RhinoApp.WriteLine("Asset Library: tools kunnen niet worden ontvangen. "+e.Message);}
 }

 public static void Stop(){
  watcher?.Dispose();watcher=null;
  try{if(File.Exists(Listener)&&File.ReadAllText(Listener).Contains(Environment.ProcessId.ToString()))File.Delete(Listener);}catch{}
 }

 static void OnFirstIdle(object? sender,EventArgs e){
  RhinoApp.Idle-=OnFirstIdle;
  try{foreach(var request in Directory.EnumerateFiles(Folder,"*.request").OrderBy(p=>p).ToList())Handle(request);}
  catch(Exception ex){RhinoApp.WriteLine("Asset Library: wachtende tools niet gelezen. "+ex.Message);}
 }

 static void Schedule(string request)=>RhinoApp.InvokeOnUiThread(new Action(()=>Handle(request)));

 static void Handle(string request){
  // Claiming by renaming makes sure only one Rhino handles a request when several are open.
  var claimed=Path.ChangeExtension(request,".claimed");
  try{File.Move(request,claimed);}catch{return;}
  try{
   if(DateTime.Now-File.GetLastWriteTime(claimed)>MaxAge)return;
   using var json=JsonDocument.Parse(File.ReadAllText(claimed));
   var path=json.RootElement.GetProperty("path").GetString()??"";
   Run(path);
  }catch(Exception e){RhinoApp.WriteLine("Asset Library: tool niet gestart. "+e.Message);}
  finally{try{File.Delete(claimed);}catch{}}
 }

 /// <summary>Opens a .gh or .ghx file in Grasshopper, or runs a .py or .rvb script.</summary>
 public static bool Run(string path){
  if(!File.Exists(path)){RhinoApp.WriteLine("Asset Library: bestand niet gevonden: "+path);return false;}
  var name=Path.GetFileNameWithoutExtension(path);
  switch(Path.GetExtension(path).ToLowerInvariant()){
   case ".gh":
   case ".ghx":
    // GH_RhinoScriptInterface: the scripting interface Grasshopper offers to other plug-ins.
    dynamic? grasshopper=RhinoApp.GetPlugInObject("Grasshopper");
    if(grasshopper!=null){grasshopper.LoadEditor();grasshopper.ShowEditor();grasshopper.OpenDocument(path);}
    else RhinoApp.RunScript("_-Grasshopper _Document _Open \""+path+"\" _Enter",false);
    break;
   case ".py":
    RhinoApp.RunScript("_-RunPythonScript \""+path+"\"",false);
    break;
   case ".rvb":
    RhinoApp.RunScript("_-LoadScript \""+path+"\"",false);
    break;
   default:
    RhinoApp.WriteLine("Asset Library: geen tool: "+path);return false;
  }
  RhinoApp.WriteLine("Asset Library: tool gestart: "+name);
  return true;
 }
}

/// <summary>Runs a tool by its file path, for use from a toolbar button or a macro.</summary>
public class AssetTool:Command{
 public override string EnglishName=>"AssetTool";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
  string path="";
  if(RhinoGet.GetString("Pad van de Grasshopper-definitie of het script",false,ref path)!=Result.Success)return Result.Cancel;
  return ToolQueue.Run(path.Trim('"'))?Result.Success:Result.Failure;
 }
}
