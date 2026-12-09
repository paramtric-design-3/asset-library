import {useState} from 'react';
import {defaultPlace,fetchSurroundings,frameOffset,triangulate,DEFAULT_HEIGHT,type Building,type Frame,type Place,type Point,type Surroundings} from './geo';
import {buildingFill,centroid,fetchAerial,fetchBag3dHeights,fetchBagBuildings,fetchBgtSurfaces,fetchParcels,SURFACE_STYLE,USE_CLASSES,YEAR_CLASSES,type ColourBy} from './nlGeo';
import {siteModel} from './siteRhino';
import {Dxf,Obj,fileName,saveBinary,saveImageWithWorld,saveText} from './cadExport';
import {Actions,CheckSpec,FrameSpec,Hint,LocationSpec,NumberSpec,PlanView,SaveMenu,Spec,Specs,ToolPage,planPath} from './GeoTool';
import {errorLine} from './errorText';
import {showToast} from './toast';

type Point3=[number,number,number];
const ATTRIBUTION_OSM='Bron: OpenStreetMap-bijdragers (ODbL)';
const escapeXml=(text:string)=>text.replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'})[c]!);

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

/** Omgeving importeren: buildings, roads, water, green and trees around a place, as a 2D drawing (DXF, SVG)
 * or as 3D volumes (DXF, OBJ) for Rhino and AutoCAD. In the Netherlands the buildings come from the BAG
 * with heights from the 3D BAG, and the cadastral parcels can be added. */
export function SiteTool({onClose}:{onClose:()=>void}) {
 const [place,setPlace]=useState<Place>(defaultPlace),[radius,setRadius]=useState(150),[frame,setFrame]=useState<Frame>('lokaal');
 const [source,setSource]=useState<'bag'|'osm'>('bag'),[withParcels,setWithParcels]=useState(true),[withBgt,setWithBgt]=useState(true),[colourBy,setColourBy]=useState<ColourBy>('geen');
 const [data,setData]=useState<Surroundings|null>(null),[loaded,setLoaded]=useState<{place:Place;radius:number}|null>(null);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState('');

 const load=async()=>{
  setBusy(true);setStatus(source==='bag'||withBgt?'Gegevens ophalen uit PDOK, 3D BAG en OpenStreetMap…':'Gegevens ophalen uit OpenStreetMap…');
  try{
   const bag=source==='bag'?Promise.all([fetchBagBuildings(place,radius),fetchBag3dHeights(place,radius).catch(()=>null)]).catch(()=>null):Promise.resolve(null);
   const parcels=withParcels?fetchParcels(place,radius).catch(()=>null):Promise.resolve(undefined);
   const surfaces=withBgt?fetchBgtSurfaces(place,radius).catch(()=>null):Promise.resolve(undefined);
   const result=await fetchSurroundings(place,radius);
   const notes:string[]=[];
   const [bagResult,parcelResult,surfaceResult]=await Promise.all([bag,parcels,surfaces]);
   if(surfaceResult)result.surfaces=surfaceResult;
   else if(withBgt)notes.push('BGT kon niet worden opgehaald.');
   if(source==='bag'){
    if(bagResult&&bagResult[0].length){
     const [buildings,heights]=bagResult;
     for(const b of buildings){const h=heights?.get(String(b.id));if(h){b.height=h;b.heightSource='3dbag'}}
     result.buildings=buildings;result.buildingSource='bag';
     if(!heights)notes.push('3D BAG gaf geen antwoord: hoogtes aangenomen.');
    }else notes.push('BAG gaf geen panden: gebouwen uit OpenStreetMap.');
   }
   if(parcelResult)result.parcels=parcelResult;
   else if(withParcels)notes.push('Percelen konden niet worden opgehaald.');
   setData(result);setLoaded({place,radius});
   const assumed=result.buildings.filter(b=>b.heightSource==='standaard').length;
   setStatus(`${result.buildings.length} gebouwen, ${result.roads.length} wegen, ${result.water.length} watervlakken, ${result.green.length} groenvlakken, ${result.trees.length} bomen`+(result.parcels?`, ${result.parcels.length} percelen`:'')+(result.surfaces?`, ${result.surfaces.length} BGT-vlakken.`:'.')
    +(assumed?` ${assumed} gebouwen zonder bekende hoogte: ${DEFAULT_HEIGHT} m aangenomen.`:'')+(notes.length?' '+notes.join(' '):''));
  }catch(error){setStatus(errorLine(error,'Ophalen uit OpenStreetMap is niet gelukt.'))}
  finally{setBusy(false)}
 };

 const exportAs=async(kind:'dxf2d'|'dxf3d'|'obj'|'svg'|'3dm'|'luchtfoto')=>{
  if(!data||!loaded)return;
  const offset=frameOffset(loaded.place,frame),shift=(p:Point):Point=>[p[0]+offset[0],p[1]+offset[1]];
  const base=fileName('Omgeving '+loaded.place.name),attribution=attributionOf(data);
  if(kind==='3dm'||kind==='luchtfoto'){
   setBusy(true);setStatus(kind==='3dm'?'Rhino-model maken…':'Luchtfoto ophalen bij PDOK…');
   try{
    if(kind==='3dm'){
     const bytes=await siteModel(data,offset,loaded.radius,`${loaded.place.name} (${loaded.place.lat.toFixed(6)}, ${loaded.place.lon.toFixed(6)}). ${attribution}`);
     setStatus('');if(await saveBinary(base+'.3dm',bytes))showToast('Opgeslagen: '+base+'.3dm');
    }else{
     const photo=await fetchAerial(loaded.place,loaded.radius,offset);
     setStatus(`Luchtfoto ${photo.size} × ${photo.size} pixels, ${Math.round(photo.pixel*100)} cm per pixel. Bron: Beeldmateriaal Nederland, PDOK (CC BY 4.0).`);
     if(await saveImageWithWorld(base+' - luchtfoto.jpg',photo.jpeg,photo.world))showToast('Opgeslagen: '+base+' - luchtfoto.jpg');
    }
   }catch(error){setStatus(errorLine(error,kind==='3dm'?'Het Rhino-model maken is niet gelukt.':'De luchtfoto ophalen is niet gelukt.'))}
   finally{setBusy(false)}
   return;
  }
  let name='',contents='';
  if(kind==='svg'){name=base+'.svg';contents=siteSvg(data,loaded.radius,colourBy,attribution)}
  else if(kind==='obj'){
   const obj=new Obj();
   data.buildings.forEach((b,i)=>{const {corners,faces}=prism(b.points,b.height,offset);obj.group('Gebouw_'+(i+1)).mesh(corners,faces)});
   name=base+' - 3D.obj';contents=obj.toString();
  }else{
   const dxf=new Dxf().layer('Omgeving-Gebouwen',8).layer('Omgeving-Wegen',9).layer('Omgeving-Water',5).layer('Omgeving-Groen',3).layer('Omgeving-Bomen',3).layer('Omgeving-Midden',1);
   if(data.parcels)dxf.layer('Omgeving-Percelen',30).layer('Omgeving-Perceelnummers',30);
   for(const surface of data.surfaces||[]){
    const style=SURFACE_STYLE[surface.kind],name='Omgeving-BGT-'+style.label.replace(/\s+/g,'-');
    dxf.layer(name,style.aci);
    for(const r of surface.rings)dxf.polyline(name,r.map(shift),true);
   }
   for(const b of data.buildings){
    if(kind==='dxf2d')dxf.polyline('Omgeving-Gebouwen',b.points.map(shift),true);
    else{const {corners,faces}=prism(b.points,b.height,offset);for(const f of faces)dxf.face('Omgeving-Gebouwen',f.map(i=>corners[i]))}
   }
   for(const road of data.roads)dxf.polyline('Omgeving-Wegen',road.points.map(shift));
   for(const water of data.water)dxf.polyline('Omgeving-Water',water.map(shift),true);
   for(const green of data.green)dxf.polyline('Omgeving-Groen',green.map(shift),true);
   for(const tree of data.trees){const [x,y]=shift(tree);dxf.circle('Omgeving-Bomen',[x,y,0],TREE_RADIUS)}
   for(const parcel of data.parcels||[]){
    dxf.polyline('Omgeving-Percelen',parcel.points.map(shift),true);
    const [x,y]=shift(centroid(parcel.points));
    if(parcel.label)dxf.text('Omgeving-Perceelnummers',[x,y,0],1,parcel.label);
   }
   dxf.point('Omgeving-Midden',[offset[0],offset[1],0]).circle('Omgeving-Midden',[offset[0],offset[1],0],loaded.radius);
   dxf.text('Omgeving-Midden',[offset[0]-loaded.radius,offset[1]-loaded.radius-6,0],2.5,`${loaded.place.name} (${loaded.place.lat.toFixed(6)}, ${loaded.place.lon.toFixed(6)}). ${attribution}`);
   name=base+(kind==='dxf3d'?' - 3D.dxf':' - 2D.dxf');contents=dxf.toString();
  }
  try{if(await saveText(name,contents))showToast('Opgeslagen: '+name)}
  catch(error){setStatus(errorLine(error,'Opslaan is niet gelukt.'))}
 };

 const ready=!!data&&!busy,fillOf=colourBy==='geen'?undefined:(b:Building)=>buildingFill(b,colourBy);
 return <ToolPage reference="Tool · Omgeving" title="Omgeving importeren" onClose={onClose}
  preview={<div className="tool-frame is-square"><PlanView radius={loaded?.radius??radius} surroundings={data} fillOf={fillOf} label="Bovenaanzicht van de omgeving"/>
   {!data&&!busy&&<p className="tool-empty">Kies een locatie en klik op Ophalen.</p>}</div>}
  caption={<span role="status">{busy?'Bezig… ':''}{status||'Bovenaanzicht, noord boven. '+(loaded?loaded.place.name:'')}{data&&colourBy!=='geen'&&<Legend by={colourBy}/>}</span>}>
  <Specs title="Instellingen">
   <LocationSpec place={place} onPlace={setPlace}/>
   <NumberSpec label="Straal" unit="m" value={radius} min={20} max={1000} step={10} onChange={setRadius}/>
   <Spec label="Gebouwen">
    <select aria-label="Bron van de gebouwen" value={source} onChange={e=>setSource(e.target.value as 'bag'|'osm')}>
     <option value="bag">BAG met hoogtes uit 3D BAG</option>
     <option value="osm">OpenStreetMap</option>
    </select>
   </Spec>
   <CheckSpec label="Wegen en terrein (BGT)" checked={withBgt} onChange={setWithBgt} title="Rijbanen, fietspaden, stoepen, bermen, groen en water als vlakken uit de BGT"/>
   <CheckSpec label="Kadastrale percelen" checked={withParcels} onChange={setWithParcels} title="Perceelgrenzen en perceelnummers uit de Kadastrale kaart"/>
   <Spec label="Kleur gebouwen">
    <select aria-label="Kleur van de gebouwen in het bovenaanzicht en de SVG" value={colourBy} onChange={e=>setColourBy(e.target.value as ColourBy)}>
     <option value="geen">Grijs</option>
     <option value="bouwjaar">Naar bouwjaar</option>
     <option value="functie">Naar functie</option>
    </select>
   </Spec>
   <FrameSpec frame={frame} onFrame={setFrame}/>
  </Specs>
  <Actions>
   <button type="button" className="tool-primary" disabled={busy} onClick={()=>void load()}>{data?'Opnieuw ophalen':'Ophalen'}</button>
   <SaveMenu disabled={!ready} items={[
    {label:'Plattegrond, DXF',onClick:()=>void exportAs('dxf2d')},
    {label:'Plattegrond, SVG',onClick:()=>void exportAs('svg')},
    {label:'3D-volumes, DXF',onClick:()=>void exportAs('dxf3d')},
    {label:'3D-volumes, OBJ',onClick:()=>void exportAs('obj')},
    {label:'Rhino-model, 3DM',onClick:()=>void exportAs('3dm')},
    {label:'Luchtfoto, JPG met JGW',onClick:()=>void exportAs('luchtfoto')},
   ]}/>
  </Actions>
  <Hint>Alle maten in meters. BAG-panden krijgen de hoogte van het dak (70e percentiel) boven maaiveld uit de 3D BAG. Bij OpenStreetMap komt de hoogte uit height of building:levels (3 m per laag). Zonder bekende hoogte is {DEFAULT_HEIGHT} m aangenomen. Bouwjaar en functie zijn alleen bekend bij BAG-panden. Het Rhino-model heeft gebouwen als gesloten volumes op een laag per functie en bomen als blok. De luchtfoto komt met een world file (.jgw) in hetzelfde coördinatenstelsel. Rijksdriehoek is benaderd tot circa 1 m. {data?attributionOf(data):ATTRIBUTION_OSM}.</Hint>
 </ToolPage>;
}

const TREE_RADIUS=2.5;

/** Credits for the sources that are in the drawing. */
function attributionOf(data:Surroundings) {
 const parts=[ATTRIBUTION_OSM];
 if(data.buildingSource==='bag')parts.push('BAG, Kadaster (CC0)','3D BAG, TU Delft (CC BY 4.0)');
 if(data.parcels)parts.push('Kadastrale kaart, Kadaster (CC BY 4.0)');
 if(data.surfaces)parts.push('BGT (CC0)');
 return parts.join('; ');
}

function Legend({by}:{by:ColourBy}) {
 const items=by==='bouwjaar'?YEAR_CLASSES:USE_CLASSES;
 return <span className="geo-legend">{items.map(item=><span key={item.label} className="geo-legend-item"><span className="geo-key" style={{background:item.fill,boxShadow:'inset 0 0 0 .5px var(--ink-70)'}}/>{item.label}</span>)}</span>;
}

/** The plan as SVG in metres (1 unit = 1 m), north up, with layers for Inkscape and Illustrator. */
function siteSvg(data:Surroundings,radius:number,colourBy:ColourBy,attribution:string) {
 const r=radius*1.05,size=(2*r).toFixed(1);
 const group=(name:string,style:string,paths:string[])=>`<g id="${name}" inkscape:groupmode="layer" inkscape:label="${name}" ${style}>\n${paths.map(d=>`<path d="${d}"/>`).join('\n')}\n</g>\n`;
 return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${size}mm" height="${size}mm" viewBox="${-r} ${-r} ${size} ${size}">\n<!-- 1 eenheid is 1 meter. ${attribution} -->\n`
  +(data.surfaces?.length?`<g id="BGT" inkscape:groupmode="layer" inkscape:label="BGT" stroke="#9a9a9a" stroke-width="0.05" fill-rule="evenodd">\n${data.surfaces.map(s=>`<path fill="${SURFACE_STYLE[s.kind].fill}" d="${s.rings.map(r=>planPath(r,true)).join('')}"><title>${escapeXml(s.functie)}</title></path>`).join('\n')}\n</g>\n`:'')
  +group('Groen','fill="#dde6d3" stroke="none"',data.green.map(g=>planPath(g,true)))
  +group('Water','fill="#c9d8e2" stroke="none"',data.water.map(w=>planPath(w,true)))
  +group('Wegen','fill="none" stroke="#000000" stroke-width="0.15"',data.roads.map(road=>planPath(road.points,false)))
  +`<g id="Gebouwen" inkscape:groupmode="layer" inkscape:label="Gebouwen" fill="#d6d6d6" stroke="#000000" stroke-width="0.25">\n${data.buildings.map(b=>{const fill=buildingFill(b,colourBy);return `<path d="${planPath(b.points,true)}"${fill?` fill="${fill}"`:''}/>`}).join('\n')}\n</g>\n`
  +`<g id="Bomen" inkscape:groupmode="layer" inkscape:label="Bomen" fill="#8fa77e" stroke="none">\n${data.trees.map(([x,y])=>`<circle cx="${x.toFixed(2)}" cy="${(-y).toFixed(2)}" r="${TREE_RADIUS}"/>`).join('\n')}\n</g>\n`
  +(data.parcels?group('Percelen','fill="none" stroke="#6f6f6f" stroke-width="0.12" stroke-dasharray="1 0.6"',data.parcels.map(p=>planPath(p.points,true)))
   +`<g id="Perceelnummers" inkscape:groupmode="layer" inkscape:label="Perceelnummers" font-family="Arial" font-size="1.2" fill="#6f6f6f" text-anchor="middle">\n${data.parcels.filter(p=>p.label).map(p=>{const [x,y]=centroid(p.points);return `<text x="${x.toFixed(2)}" y="${(-y).toFixed(2)}">${escapeXml(p.label)}</text>`}).join('\n')}\n</g>\n`:'')
  +'</svg>\n';
}
