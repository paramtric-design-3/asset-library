import {useState} from 'react';
import {defaultPlace,fetchSurroundings,frameOffset,triangulate,DEFAULT_HEIGHT,type Frame,type Place,type Point,type Surroundings} from './geo';
import {Dxf,Obj,fileName,saveText} from './cadExport';
import {FrameField,LocationField,NumberField,PlanView,Status,ToolHead,planPath} from './GeoTool';
import {errorLine} from './errorText';
import {showToast} from './toast';

type Point3=[number,number,number];
const ATTRIBUTION='Bron: OpenStreetMap-bijdragers (ODbL)';

/** Walls and roof of one building as corners and faces: n wall quads and a triangulated flat roof. */
export function prism(points:Point[],height:number,offset:Point,base=0):{corners:Point3[];faces:number[][];roof:[number,number,number][]} {
 const n=points.length,corners:Point3[]=[];
 for(const [x,y] of points)corners.push([x+offset[0],y+offset[1],base]);
 for(const [x,y] of points)corners.push([x+offset[0],y+offset[1],base+height]);
 const faces:number[][]=[];
 for(let i=0;i<n;i++){const j=(i+1)%n;faces.push([i,j,n+j,n+i])}
 const roof=triangulate(points);
 for(const [a,b,c] of roof)faces.push([n+a,n+b,n+c]);
 // The bottom closes the volume, so Rhino can make a closed polysurface of it.
 for(const [a,b,c] of roof)faces.push([c,b,a]);
 return {corners,faces,roof};
}

/** Omgeving importeren: buildings, roads and water from OpenStreetMap around a place,
 * as a 2D drawing (DXF, SVG) or as 3D volumes (DXF, OBJ) for Rhino and AutoCAD. */
export function SiteTool({onClose}:{onClose:()=>void}) {
 const [place,setPlace]=useState<Place>(defaultPlace),[radius,setRadius]=useState(150),[frame,setFrame]=useState<Frame>('lokaal');
 const [data,setData]=useState<Surroundings|null>(null),[loaded,setLoaded]=useState<{place:Place;radius:number}|null>(null);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');

 const load=async()=>{
  setBusy(true);setStatus('Gegevens ophalen uit OpenStreetMap…');
  try{
   const result=await fetchSurroundings(place,radius);
   setData(result);setLoaded({place,radius});
   const assumed=result.buildings.filter(b=>b.heightSource==='standaard').length;
   setStatus(`${result.buildings.length} gebouwen, ${result.roads.length} wegen, ${result.water.length} watervlakken.`+(assumed?` ${assumed} gebouwen zonder hoogte in OpenStreetMap: ${DEFAULT_HEIGHT} m aangenomen.`:''));
  }catch(error){setStatus(errorLine(error,'Ophalen uit OpenStreetMap is niet gelukt.'))}
  finally{setBusy(false)}
 };

 const exportAs=async(kind:'dxf2d'|'dxf3d'|'obj'|'svg')=>{
  if(!data||!loaded)return;
  const offset=frameOffset(loaded.place,frame),shift=(p:Point):Point=>[p[0]+offset[0],p[1]+offset[1]];
  const base=fileName('Omgeving '+loaded.place.name);
  let name='',contents='';
  if(kind==='svg'){name=base+'.svg';contents=siteSvg(data,loaded.radius)}
  else if(kind==='obj'){
   const obj=new Obj();
   data.buildings.forEach((b,i)=>{const {corners,faces}=prism(b.points,b.height,offset);obj.group('Gebouw_'+(i+1)).mesh(corners,faces)});
   name=base+' - 3D.obj';contents=obj.toString();
  }else{
   const dxf=new Dxf().layer('Omgeving-Gebouwen',8).layer('Omgeving-Wegen',9).layer('Omgeving-Water',5).layer('Omgeving-Midden',1);
   for(const b of data.buildings){
    if(kind==='dxf2d')dxf.polyline('Omgeving-Gebouwen',b.points.map(shift),true);
    else{const {corners,faces}=prism(b.points,b.height,offset);for(const f of faces)dxf.face('Omgeving-Gebouwen',f.map(i=>corners[i]))}
   }
   for(const road of data.roads)dxf.polyline('Omgeving-Wegen',road.points.map(shift));
   for(const water of data.water)dxf.polyline('Omgeving-Water',water.map(shift),true);
   dxf.point('Omgeving-Midden',[offset[0],offset[1],0]).circle('Omgeving-Midden',[offset[0],offset[1],0],loaded.radius);
   dxf.text('Omgeving-Midden',[offset[0]-loaded.radius,offset[1]-loaded.radius-6,0],2.5,`${loaded.place.name} (${loaded.place.lat.toFixed(6)}, ${loaded.place.lon.toFixed(6)}). ${ATTRIBUTION}`);
   name=base+(kind==='dxf3d'?' - 3D.dxf':' - 2D.dxf');contents=dxf.toString();
  }
  try{if(await saveText(name,contents))showToast('Opgeslagen: '+name)}
  catch(error){setStatus(errorLine(error,'Opslaan is niet gelukt.'))}
 };

 const ready=!!data&&!busy;
 return <main className="line-tool geo-tool">
  <ToolHead title="Omgeving importeren" onClose={onClose}/>
  <div className="line-tool-body">
   <aside className="line-tool-panel" aria-label="Instellingen">
    <LocationField place={place} onPlace={setPlace}/>
    <NumberField label="Straal" unit="m, 20 tot 1000" value={radius} min={20} max={1000} step={10} onChange={setRadius}/>
    <button type="button" className="tool-run" disabled={busy} onClick={()=>void load()}>{data?'Opnieuw ophalen':'Ophalen'}</button>
    <Status busy={busy} text={status}/>
    <FrameField frame={frame} onFrame={setFrame}/>
    <div className="line-tool-actions">
     <button type="button" disabled={!ready} onClick={()=>void exportAs('dxf2d')}>Plattegrond als DXF</button>
     <button type="button" disabled={!ready} onClick={()=>void exportAs('dxf3d')}>3D-volumes als DXF</button>
     <button type="button" disabled={!ready} onClick={()=>void exportAs('obj')}>3D-volumes als OBJ</button>
     <button type="button" disabled={!ready} onClick={()=>void exportAs('svg')}>Plattegrond als SVG</button>
    </div>
    <p className="line-tool-hint">Alle maten in meters. Gebouwhoogte komt uit de OSM-velden height of building:levels (3 m per laag), anders {DEFAULT_HEIGHT} m. Rijksdriehoek is benaderd en klopt tot op circa 1 m. {ATTRIBUTION}.</p>
   </aside>
   <div className="geo-views">
    <figure><figcaption>Bovenaanzicht{loaded?' · '+loaded.place.name:''}</figcaption>
     <div className="line-tool-frame geo-frame"><PlanView radius={loaded?.radius??radius} surroundings={data} label="Bovenaanzicht van de omgeving"/>
      {!data&&!busy&&<p className="line-tool-empty">Kies een locatie en klik op Ophalen.</p>}
     </div>
    </figure>
   </div>
  </div>
 </main>;
}

/** The plan as SVG in metres (1 unit = 1 m), north up, with layers for Inkscape and Illustrator. */
function siteSvg(data:Surroundings,radius:number) {
 const r=radius*1.05,size=(2*r).toFixed(1);
 const group=(name:string,style:string,paths:string[])=>`<g id="${name}" inkscape:groupmode="layer" inkscape:label="${name}" ${style}>\n${paths.map(d=>`<path d="${d}"/>`).join('\n')}\n</g>\n`;
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${size}mm" height="${size}mm" viewBox="${-r} ${-r} ${size} ${size}">\n<!-- 1 eenheid is 1 meter. ${ATTRIBUTION} -->\n`
  +group('Water','fill="#c9d8e2" stroke="none"',data.water.map(w=>planPath(w,true)))
  +group('Wegen','fill="none" stroke="#000000" stroke-width="0.15"',data.roads.map(road=>planPath(road.points,false)))
  +group('Gebouwen','fill="#d6d6d6" stroke="#000000" stroke-width="0.25"',data.buildings.map(b=>planPath(b.points,true)))
  +'</svg>\n';
}
