using System;
using System.Collections.Generic;
using Point = System.Drawing.Point;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Windows.Forms;
using Rhino;
using Rhino.Display;
using Rhino.DocObjects;
using Rhino.FileIO;
using Rhino.Geometry;
using Rhino.Geometry.Intersect;
using RhinoWindows.Forms;
namespace AssetLibraryRhino;

/// <summary>
/// Catches a model dragged from the Asset Library app onto a Rhino view and places it as a block at the drop point,
/// without Rhino's own Open/Insert/Import question. Before a drag the app writes drag.json in the shared folder with
/// the path; only that file is taken over. A .3dm dragged from Explorer keeps Rhino's normal behaviour.
/// </summary>
internal class AssetDropTarget:RhinoDropTarget{
 static string Marker=>Path.Combine(Library.DataFolder,"drag.json");
 /// <summary>A marker older than this belongs to an earlier drag.</summary>
 static readonly TimeSpan MaxAge=TimeSpan.FromMinutes(2);

 public AssetDropTarget(){
  Enable=true;
  AllowDropOnRhinoView=true;
  AllowDropOnObject=true;
 }

 protected override bool SupportDataObject(DataObject data)=>DraggedModel(data)!=null;

 protected override bool OnDropOnRhinoView(RhinoView view,DataObject data,DragDropEffects effect,Point point)=>Drop(view,data,point);

 protected override bool OnDropOnObject(ObjRef objRef,RhinoView view,DataObject data,DragDropEffects effect,Point point)=>Drop(view,data,point);

 /// <summary>The model the app is dragging: one .3dm file whose path matches the app's drag.json.</summary>
 static (string Path,string Name)? DraggedModel(DataObject? data){
  try{
   if(data==null||!data.ContainsFileDropList())return null;
   var files=data.GetFileDropList();
   if(files.Count!=1||files[0] is not string file||!file.EndsWith(".3dm",StringComparison.OrdinalIgnoreCase))return null;
   if(!File.Exists(Marker)||DateTime.Now-File.GetLastWriteTime(Marker)>MaxAge)return null;
   using var json=JsonDocument.Parse(File.ReadAllText(Marker));
   var root=json.RootElement;
   var path=root.GetProperty("path").GetString()??"";
   if(!string.Equals(Path.GetFullPath(path),Path.GetFullPath(file),StringComparison.OrdinalIgnoreCase))return null;
   var name=root.TryGetProperty("name",out var n)?n.GetString():null;
   return (file,string.IsNullOrWhiteSpace(name)?Path.GetFileNameWithoutExtension(file):name!.Trim());
  }catch{return null;}
 }

 static bool Drop(RhinoView view,DataObject data,Point point){
  var model=DraggedModel(data);
  if(model==null)return false;
  try{File.Delete(Marker);}catch{}
  try{
   var doc=view.Document;
   var at=DropPoint(view,point);
   return BlockImport.Place(doc,model.Value.Path,model.Value.Name,at);
  }catch(Exception e){RhinoApp.WriteLine("Asset Library: object niet geplaatst. "+e.Message);return false;}
 }

 /// <summary>The point under the cursor on the view's construction plane.</summary>
 static Point3d DropPoint(RhinoView view,Point point){
  // The drop point is in view coordinates; a point outside the view is taken as a screen point.
  var size=view.ActiveViewport.Size;
  if(point.X<0||point.Y<0||point.X>size.Width||point.Y>size.Height)point=view.ScreenToClient(point);
  var viewport=view.ActiveViewport;
  var plane=viewport.ConstructionPlane();
  var ray=viewport.ClientToWorld(new Point2d(point.X,point.Y));
  return Intersection.LinePlane(ray,plane,out double t)?ray.PointAt(t):plane.Origin;
 }
}

/// <summary>Brings a library model into a document as one block, keeping its layers, colours and nested blocks.</summary>
internal static class BlockImport{
 const string Prefix="Asset Library: ";

 /// <summary>Places the model as a block at a point. A model placed before in this document reuses its block.</summary>
 public static bool Place(RhinoDoc doc,string path,string name,Point3d at){
  uint undo=doc.BeginUndoRecord("Asset Library: "+name);
  try{
   int index=Definition(doc,path,name);
   var id=doc.Objects.AddInstanceObject(index,Transform.Translation(at-Point3d.Origin));
   if(id==Guid.Empty){RhinoApp.WriteLine("Asset Library: blok niet geplaatst.");return false;}
   doc.Objects.UnselectAll();doc.Objects.Select(id);
   doc.Views.Redraw();
   RhinoApp.WriteLine("Asset Library: "+name+" geplaatst.");
   return true;
  }finally{doc.EndUndoRecord(undo);}
 }

 /// <summary>The block for a model file: the one made earlier from the same file, or a new one named after the object.</summary>
 public static int Definition(RhinoDoc doc,string path,string name){
  var description=Prefix+path;
  var earlier=doc.InstanceDefinitions.FirstOrDefault(d=>d!=null&&!d.IsDeleted&&d.Description==description);
  if(earlier!=null)return earlier.Index;
  using var file=File3dm.Read(path)??throw new InvalidOperationException("Het model kan niet worden gelezen.");
  if(doc.ModelUnitSystem==UnitSystem.None)throw new InvalidOperationException("Het Rhino-model heeft geen eenheden.");
  // A model without units is taken as millimetres, the unit of the library.
  var units=file.Settings.ModelUnitSystem==UnitSystem.None?UnitSystem.Millimeters:file.Settings.ModelUnitSystem;
  var copy=new Copy(doc,file,RhinoMath.UnitScale(units,doc.ModelUnitSystem));
  var top=file.Objects.Where(o=>!o.Attributes.IsInstanceDefinitionObject&&o.Attributes.Space==ActiveSpace.ModelSpace).ToList();
  var (geometry,attributes)=copy.Objects(top);
  if(geometry.Count==0)throw new InvalidOperationException("Het model is leeg.");
  int index=doc.InstanceDefinitions.Add(UniqueName(doc,name),description,Point3d.Origin,geometry,attributes);
  if(index<0)throw new InvalidOperationException("Het blok kan niet worden gemaakt.");
  return index;
 }

 static string UniqueName(RhinoDoc doc,string name){
  var clean=string.IsNullOrWhiteSpace(name)?"Asset":name.Trim();
  var candidate=clean;
  for(int n=2;doc.InstanceDefinitions.Find(candidate)!=null;n++)candidate=clean+" ("+n+")";
  return candidate;
 }

 /// <summary>Copies objects, layers and nested blocks from a file into a document, scaled to its units.</summary>
 sealed class Copy{
  readonly RhinoDoc doc;readonly File3dm file;readonly Transform scale,unscale;
  readonly Dictionary<Guid,Guid> blocks=new();readonly Dictionary<int,int> layers=new();
  public Copy(RhinoDoc doc,File3dm file,double factor){
   this.doc=doc;this.file=file;
   scale=Transform.Scale(Point3d.Origin,factor);
   unscale=Transform.Scale(Point3d.Origin,1/factor);
  }

  public (List<GeometryBase>,List<ObjectAttributes>) Objects(IEnumerable<File3dmObject> objects){
   var geometry=new List<GeometryBase>();var attributes=new List<ObjectAttributes>();
   foreach(var obj in objects){
    GeometryBase? g;
    if(obj.Geometry is InstanceReferenceGeometry reference){
     var block=Block(reference.ParentIdefId);
     if(block==Guid.Empty)continue;
     // The nested block is scaled itself, so its placement is scaled around it.
     g=new InstanceReferenceGeometry(block,scale*reference.Xform*unscale);
    }else{
     g=obj.Geometry?.Duplicate();
     if(g==null||!g.IsValid||!g.Transform(scale))continue;
    }
    var a=obj.Attributes.Duplicate();
    a.ObjectId=Guid.Empty;
    a.RemoveFromAllGroups();
    a.LayerIndex=Layer(obj.Attributes.LayerIndex);
    if(a.MaterialSource==ObjectMaterialSource.MaterialFromObject)a.MaterialSource=ObjectMaterialSource.MaterialFromLayer;
    geometry.Add(g);attributes.Add(a);
   }
   return (geometry,attributes);
  }

  /// <summary>The document block for a block in the file; added once.</summary>
  Guid Block(Guid id){
   if(blocks.TryGetValue(id,out var known))return known;
   blocks[id]=Guid.Empty;// guards against a block that contains itself
   var definition=file.AllInstanceDefinitions.FindId(id);
   if(definition==null)return Guid.Empty;
   var members=definition.GetObjectIds().Select(m=>file.Objects.FindId(m)).Where(o=>o!=null).Cast<File3dmObject>();
   var (geometry,attributes)=Objects(members);
   if(geometry.Count==0)return Guid.Empty;
   var name=definition.Name;
   var existing=doc.InstanceDefinitions.Find(name);
   if(existing!=null&&!existing.IsDeleted)name=UniqueName(doc,name);
   int index=doc.InstanceDefinitions.Add(name,definition.Description,Point3d.Origin,geometry,attributes);
   var result=index<0?Guid.Empty:doc.InstanceDefinitions[index].Id;
   blocks[id]=result;
   return result;
  }

  /// <summary>The document layer with the same full path as a layer in the file; added with its colour when missing.</summary>
  int Layer(int fileIndex){
   if(layers.TryGetValue(fileIndex,out var known))return known;
   var source=file.AllLayers.FindIndex(fileIndex);
   int result=doc.Layers.CurrentLayerIndex;
   if(source!=null){
    int parent=-1;
    if(source.ParentLayerId!=Guid.Empty&&file.AllLayers.FindId(source.ParentLayerId) is Layer up)parent=Layer(up.Index);
    var parentId=parent>=0?doc.Layers[parent].Id:Guid.Empty;
    var found=doc.Layers.FirstOrDefault(l=>l!=null&&!l.IsDeleted&&l.Name==source.Name&&l.ParentLayerId==parentId);
    if(found!=null)result=found.Index;
    else{
     var layer=new Layer{Name=source.Name,Color=source.Color,PlotColor=source.PlotColor,PlotWeight=source.PlotWeight,ParentLayerId=parentId};
     int added=doc.Layers.Add(layer);
     if(added>=0)result=added;
    }
   }
   layers[fileIndex]=result;
   return result;
  }
 }
}
