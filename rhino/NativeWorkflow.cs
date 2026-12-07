using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Text.Json;
using System.Security.Cryptography;
using Rhino;
using Rhino.Commands;
using Rhino.Input;
using Rhino.Geometry;
using Rhino.DocObjects;
using Rhino.FileIO;
namespace AssetLibraryRhino;
public class AssetPublish:Command{
 public override string EnglishName=>"AssetPublish";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){
 if(!Directory.Exists(Library.Folder))return Result.Failure;
 var rc=RhinoGet.GetMultipleObjects("Select geometry to publish",false,ObjectType.AnyObject,out var refs);if(rc!=Result.Success)return rc;
 string name="";if(RhinoGet.GetString("Asset name",false,ref name)!=Result.Success||string.IsNullOrWhiteSpace(name))return Result.Cancel;
 if(RhinoGet.GetPoint("Asset insertion origin",false,out var origin)!=Result.Success)return Result.Cancel;
 if(doc.ModelUnitSystem==UnitSystem.None)return Result.Failure;
 string temp=Path.Combine(Path.GetTempPath(),Guid.NewGuid()+".3dm");
 try{using var file=new File3dm();file.Settings.ModelUnitSystem=doc.ModelUnitSystem;
 foreach(var obj in refs){var g=obj.Geometry()?.Duplicate();if(g==null||!g.IsValid||g is InstanceReferenceGeometry)return Result.Failure;if(!g.Transform(Transform.Translation(Point3d.Origin-origin)))return Result.Failure;file.Objects.Add(g,new ObjectAttributes{ColorSource=ObjectColorSource.ColorFromObject,ObjectColor=obj.Object().Attributes.ObjectColor});}
 if(!file.Write(temp,8))return Result.Failure;
 // Same layout as the desktop app: 3D objecten\Overig\<Naam>\<Naam>.3dm. The app takes the category from the folder; move it to the right category there.
 string clean=new string(name.Trim().Select(c=>Path.GetInvalidFileNameChars().Contains(c)?' ':c).Take(90).ToArray()).Trim().TrimEnd('.');if(clean.Length==0)return Result.Cancel;
 string dir=Path.Combine(Library.Folder,"3D objecten","Overig",clean);string model=Path.Combine(dir,clean+".3dm");if(File.Exists(model)){RhinoApp.WriteLine("Er staat al een object met deze naam: "+model);return Result.Failure;}
 Directory.CreateDirectory(dir);File.Copy(temp,model);
 try{using var thumbnail=AssetThumbnail.Create(model);}catch(Exception e){RhinoApp.WriteLine("Preview: "+e.Message);}
 RhinoApp.WriteLine("Published: "+name);return Result.Success;
 }catch(Exception e){RhinoApp.WriteLine(e.Message);return Result.Failure;}finally{if(File.Exists(temp))File.Delete(temp);}
 }}
internal static class ParametricGeometry{
 public static List<GeometryBase> Build(string family,double l,double w,double h,double t,int n,double scale){
 if(!new[]{l,w,h,t,scale}.All(double.IsFinite)||l<500||l>6000||w<300||w>3000||h<250||h>2500||t<10||t>Math.Min(200,Math.Min(h/3,w/4))||n<1||n>8||scale<=0)throw new ArgumentException("Invalid dimensions");
 var list=new List<GeometryBase>();
 void Box(double x,double y,double z,double a,double b,double c){if(Math.Min(a,Math.Min(b,c))<=0)throw new ArgumentException("Invalid component");list.Add(new BoundingBox(new Point3d((x-a/2)*scale,(y-b/2)*scale,z*scale),new Point3d((x+a/2)*scale,(y+b/2)*scale,(z+c)*scale)).ToBrep());}
 switch(family){
 case "011":Box(0,0,0,l+2*t,w+2*t,250);Box(0,0,250,l,w,200);Box(-l/2-t/2,0,0,t,w+2*t,h);break;
 case "001":double seat=h*.55;Box(0,0,0,l,w,seat-t);Box(0,w/2-t/2,seat-t,l,t,h-seat+t);for(int i=0;i<n;i++)Box(-l/2+(i+.5)*l/n,-t/2,seat-t,l/n-8,w-t,t);break;
 case "006":Box(0,0,0,l,w,t);Box(0,0,h-t,l,w,t);for(int i=0;i<=n;i++)Box(-l/2+t/2+i*(l-t)/n,0,t,t,w,h-2*t);for(int i=0;i<n;i++)Box(-l/2+(i+.5)*l/n,-w/2-t/2,t,l/n-4,t,h-2*t);break;
 case "013":foreach(var p in new[]{(l/2,h-t,t),(l*.16,0.0,h-t)})list.Add(new Cylinder(new Circle(new Plane(new Point3d(0,0,p.Item2*scale),Vector3d.ZAxis),p.Item1*scale),p.Item3*scale).ToBrep(true,true));break;
 case "003":case "004":case "012":Box(0,0,h-t,l,w,t);foreach(int x in new[]{-1,1})foreach(int y in new[]{-1,1})Box(x*(l/2-100),y*(w/2-100),0,70,70,h-t);break;
 default:throw new ArgumentException("Unsupported family");}
 return list;
 }
 public static Result Insert(RhinoDoc doc,string json,Transform? placement=null,Guid? replace=null){
 using var j=JsonDocument.Parse(json);var r=j.RootElement;if(r.GetProperty("schema").GetInt32()!=1||r.GetProperty("units").GetString()!="mm")return Result.Failure;var p=r.GetProperty("parameters");string family=r.GetProperty("asset").GetString()??"";
 if(doc.ModelUnitSystem==UnitSystem.None)return Result.Failure;
 if(family=="013"&&p.GetProperty("length").GetDouble()!=p.GetProperty("width").GetDouble())return Result.Failure;
 var g=Build(family,p.GetProperty("length").GetDouble(),p.GetProperty("width").GetDouble(),p.GetProperty("height").GetDouble(),p.GetProperty("thickness").GetDouble(),p.GetProperty("modules").GetInt32(),RhinoMath.UnitScale(UnitSystem.Millimeters,doc.ModelUnitSystem));
 string material=p.GetProperty("material").GetString()??"Oak";var color=material switch{"Walnut"=>System.Drawing.Color.FromArgb(129,96,74),"Black"=>System.Drawing.Color.FromArgb(69,69,69),"Travertine"=>System.Drawing.Color.FromArgb(222,213,195),_=>System.Drawing.Color.FromArgb(203,178,142)};
 var attrs=g.Select(_=>new ObjectAttributes{LayerIndex=doc.Layers.CurrentLayerIndex,ColorSource=ObjectColorSource.ColorFromObject,ObjectColor=color}).ToList();
 if(placement==null){if(RhinoGet.GetPoint("Insertion point",false,out var pt)!=Result.Success)return Result.Cancel;placement=Transform.Translation(pt-Point3d.Origin);}
 uint undo=doc.BeginUndoRecord("Archive parametric block");try{int idx=doc.InstanceDefinitions.Add("Archive_"+Guid.NewGuid().ToString("N"),family,Point3d.Origin,g,attrs);if(idx<0)return Result.Failure;var a=new ObjectAttributes();a.SetUserString("Archive.Parameters",json);var id=doc.Objects.AddInstanceObject(idx,placement.Value,a);if(id==Guid.Empty)return Result.Failure;if(replace.HasValue&&!doc.Objects.Delete(replace.Value,true)){doc.Objects.Delete(id,true);return Result.Failure;}doc.Views.Redraw();return Result.Success;}finally{doc.EndUndoRecord(undo);}
 }
}
public class AssetParametric:Command{
 public override string EnglishName=>"AssetParametric";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){string path="";if(RhinoGet.GetString("Parameter JSON file path",false,ref path)!=Result.Success)return Result.Cancel;try{return ParametricGeometry.Insert(doc,File.ReadAllText(path.Trim('"')));}catch(Exception e){RhinoApp.WriteLine(e.Message);return Result.Failure;}}
}
public class AssetEdit:Command{
 public override string EnglishName=>"AssetEdit";
 protected override Result RunCommand(RhinoDoc doc,RunMode mode){if(RhinoGet.GetOneObject("Select parametric archive block",false,ObjectType.InstanceReference,out var obj)!=Result.Success)return Result.Cancel;if(obj.Object() is not InstanceObject inst)return Result.Failure;string? json=inst.Attributes.GetUserString("Archive.Parameters");if(json==null)return Result.Failure;
 try{using var j=JsonDocument.Parse(json);var root=j.RootElement;var p=root.GetProperty("parameters");double l=p.GetProperty("length").GetDouble(),w=p.GetProperty("width").GetDouble(),h=p.GetProperty("height").GetDouble(),t=p.GetProperty("thickness").GetDouble();if(RhinoGet.GetNumber("Length mm",false,ref l)!=Result.Success)return Result.Cancel;if(root.GetProperty("asset").GetString()=="013")w=l;else if(RhinoGet.GetNumber("Width mm",false,ref w)!=Result.Success)return Result.Cancel;if(RhinoGet.GetNumber("Height mm",false,ref h)!=Result.Success||RhinoGet.GetNumber("Thickness mm",false,ref t)!=Result.Success)return Result.Cancel;string next=JsonSerializer.Serialize(new{schema=1,asset=root.GetProperty("asset").GetString(),units="mm",parameters=new{length=l,width=w,height=h,thickness=t,modules=p.GetProperty("modules").GetInt32(),material=p.GetProperty("material").GetString()}});return ParametricGeometry.Insert(doc,next,inst.InstanceXform,inst.Id);}catch(Exception e){RhinoApp.WriteLine(e.Message);return Result.Failure;}}
}
