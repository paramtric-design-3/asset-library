import type {RhinoModule} from 'rhino3dm';
import {rhino} from './rhinoModule';
import type {Point,SurfaceKind,Surroundings} from './geo';
import {SURFACE_STYLE,USE_CLASSES,centroid,useClassOf} from './nlGeo';

type Rgb={r:number;g:number;b:number;a:number};
const hex=(value:string):Rgb=>({r:parseInt(value.slice(1,3),16),g:parseInt(value.slice(3,5),16),b:parseInt(value.slice(5,7),16),a:255});
const INK=hex('#131313'),GREY=hex('#6f6f6f');

/** The surroundings as a Rhino 7/8 file in metres. Buildings are closed extrusions (solids) on a layer per use
 * when the BAG gives one; trees are instances of one block "Boom"; BGT surfaces, water, green and parcels are
 * closed curves on their own layers under Omgeving. Object names carry the BAG id, building year and height. */
export async function siteModel(data:Surroundings,offset:Point,radius:number,note:string):Promise<Uint8Array> {
 const rh:RhinoModule=await rhino();
 const file=new rh.File3dm();
 file.settings().modelUnitSystem=rh.UnitSystem.Meters;
 const layers=file.layers();
 const root=new rh.Layer();root.name='Omgeving';root.color=INK;
 const rootId=layers.findIndex(layers.add(root)).id;
 const layer=(name:string,colour:Rgb,parent=rootId)=>{
  const l=new rh.Layer();l.name=name;l.parentLayerId=parent;l.color=colour;l.plotColor=colour;
  const index=layers.add(l);
  return {index,id:layers.findIndex(index).id};
 };
 const attributes=(layerIndex:number,name='')=>{const a=new rh.ObjectAttributes();a.layerIndex=layerIndex;if(name)a.name=name;return a};
 const at=([x,y]:Point,z=0)=>[x+offset[0],y+offset[1],z];
 const closed=(points:Point[])=>[...points,points[0]].map(p=>at(p));

 // Buildings: one sublayer per use class when the BAG gives uses, otherwise one layer.
 const buildings=layer('Gebouwen',INK);
 const byUse=data.buildingSource==='bag';
 const useLayers=new Map<string,number>();
 const useLayer=(label:string,fill:string)=>{if(!useLayers.has(label))useLayers.set(label,layer(label,hex(fill),buildings.id).index);return useLayers.get(label)!};
 if(byUse)for(const c of USE_CLASSES)useLayer(c.label,c.fill);
 for(const b of data.buildings){
  const use=byUse?useClassOf(b):undefined;
  const target=byUse?(use?useLayer(use.label,use.fill):useLayer('Onbekend','#bdbdbd')):buildings.index;
  const name=[b.name||(typeof b.id==='string'&&b.id?'Pand '+b.id:''),b.year?'bouwjaar '+b.year:'',b.height.toFixed(1)+' m'].filter(Boolean).join(' · ');
  const curve=new rh.PolylineCurve(closed(b.points));
  const solid=rh.Extrusion.create(curve,b.height,true);
  if(solid&&solid.isValid)file.objects().addExtrusion(solid,attributes(target,name));
  else file.objects().addPolyline(closed(b.points),attributes(target,name));
 }

 if(data.surfaces?.length){
  const bgt=layer('BGT',GREY),kinds=new Map<SurfaceKind,number>();
  for(const s of data.surfaces){
   if(!kinds.has(s.kind))kinds.set(s.kind,layer(SURFACE_STYLE[s.kind].label,hex(SURFACE_STYLE[s.kind].fill),bgt.id).index);
   for(const r of s.rings)file.objects().addPolyline(closed(r),attributes(kinds.get(s.kind)!,s.functie));
  }
 }
 if(data.roads.length){const l=layer('Wegen (as)',GREY).index;for(const road of data.roads)file.objects().addPolyline(road.points.map(p=>at(p)),attributes(l,road.name))}
 if(data.water.length){const l=layer('Water',hex('#7f9fb5')).index;for(const w of data.water)file.objects().addPolyline(closed(w),attributes(l))}
 if(data.green.length){const l=layer('Groen',hex('#8fa77e')).index;for(const g of data.green)file.objects().addPolyline(closed(g),attributes(l))}

 if(data.trees.length){
  const l=layer('Bomen',hex('#5f7f4f')).index;
  let block=-1;
  try{
   const crown=new rh.Circle(2.5);
   block=file.instanceDefinitions().add('Boom','Boom, kroon 5 m','','',[0,0,0],[crown.toNurbsCurve()],[attributes(l)]);
  }catch{block=-1}
  // The typings miss the constructor (block id, transform) that rhino3dm has.
  const Reference=rh.InstanceReference as unknown as new(id:string,xform:unknown)=>InstanceType<RhinoModule['InstanceReference']>;
  const definition=block>=0?file.instanceDefinitions().get(block):null;
  for(const t of data.trees){
   const [x,y]=at(t);
   if(definition){
    try{file.objects().addInstanceObject(new Reference(definition.id,rh.Transform.translationXYZ(x,y,0)),attributes(l));continue}catch{/* fall back to a circle */}
   }
   file.objects().addCircle(new rh.Circle([x,y,0],2.5),attributes(l));
  }
 }

 if(data.parcels?.length){
  const l=layer('Percelen',hex('#9a6a3a')).index,labels=layer('Perceelnummers',hex('#9a6a3a')).index;
  for(const p of data.parcels){
   file.objects().addPolyline(closed(p.points),attributes(l,p.label));
   if(p.label)file.objects().addTextDot(p.label,at(centroid(p.points)),attributes(labels));
  }
 }

 const centre=layer('Midden',hex('#c0392b')).index;
 file.objects().addPoint([offset[0],offset[1],0],attributes(centre,note));
 file.objects().addCircle(new rh.Circle([offset[0],offset[1],0],radius),attributes(centre));
 return file.toByteArray();
}
