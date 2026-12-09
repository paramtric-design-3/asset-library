import {DEFAULT_HEIGHT,localProjection,ring,signedArea,toRD,webRequest,type Building,type Parcel,type Place,type Point,type Surface,type SurfaceKind} from './geo';

/** Dutch open data around a place: buildings from the BAG (Kadaster, via PDOK) with heights from the 3D BAG
 * (TU Delft, CC BY 4.0), and cadastral parcels from the Kadastrale kaart (Kadaster, via PDOK). */

const BAG='https://api.pdok.nl/kadaster/bag/ogc/v2/collections/pand/items';
const PARCELS='https://api.pdok.nl/kadaster/brk-kadastrale-kaart/ogc/v1/collections/perceel/items';
const BAG3D='https://api.3dbag.nl/collections/pand/items';

type Geometry={type:string;coordinates:unknown};
type Feature={id?:string;properties?:Record<string,unknown>;geometry?:Geometry|null};
type Page={features?:Feature[];links?:{rel?:string;href?:string}[]};

/** Statuses of a BAG pand that do not stand (yet, or any more). */
const NOT_STANDING=new Set(['Pand gesloopt','Niet gerealiseerd pand','Pand ten onrechte opgevoerd','Bouwvergunning verleend']);

/** A square around the place in degrees (CRS84), for the bbox of an OGC API request. */
function boxDegrees(center:Place,radius:number) {
 const dLat=radius/110540,dLon=radius/(111320*Math.cos(center.lat*Math.PI/180));
 return [center.lon-dLon,center.lat-dLat,center.lon+dLon,center.lat+dLat].map(v=>v.toFixed(6)).join(',');
}

/** Follows the "next" links of an OGC API answer, at most maxPages pages. */
async function allFeatures(first:string,maxPages:number):Promise<Feature[]> {
 const out:Feature[]=[];
 let url:string|undefined=first;
 for(let page=0;url&&page<maxPages;page++){
  const data:Page=JSON.parse(await webRequest(url,{accept:'application/geo+json, application/json'}));
  out.push(...(data.features||[]));
  url=data.links?.find(link=>link.rel==='next')?.href;
 }
 return out;
}

/** The outer rings of a Polygon or MultiPolygon in lon/lat. */
function outerRings(geometry:Geometry|null|undefined):number[][][] {
 if(!geometry)return [];
 if(geometry.type==='Polygon')return [(geometry.coordinates as number[][][])[0]];
 if(geometry.type==='MultiPolygon')return (geometry.coordinates as number[][][][]).map(polygon=>polygon[0]);
 return [];
}

const near=(points:Point[],radius:number)=>points.some(([x,y])=>x*x+y*y<=radius*radius);

/** BAG panden around a place, without heights yet: outline, bouwjaar and gebruiksdoel. */
export async function fetchBagBuildings(center:Place,radius:number):Promise<Building[]> {
 const features=await allFeatures(`${BAG}?f=json&limit=1000&bbox=${boxDegrees(center,radius)}`,10);
 const project=localProjection(center),out:Building[]=[];
 for(const feature of features){
  const p=feature.properties||{};
  if(NOT_STANDING.has(String(p.status||'')))continue;
  const id=String(p.identificatie||feature.id||'');
  const use=Array.isArray(p.gebruiksdoel)?p.gebruiksdoel.join(', '):String(p.gebruiksdoel||'');
  const year=Number(p.bouwjaar)||undefined;
  for(const outer of outerRings(feature.geometry)){
   const points=ring(outer.map(([lon,lat])=>project(lat,lon)));
   if(points.length<3||Math.abs(signedArea(points))<=1||!near(points,radius))continue;
   out.push({id,points,height:DEFAULT_HEIGHT,heightSource:'standaard',name:'',year:year&&year<9999?year:undefined,use});
  }
 }
 return out;
}

/** Height above ground per BAG identificatie from the 3D BAG: the 70th percentile of the roof minus
 * the ground level, both in metres NAP. The API gives at most 50 buildings a page, so a large radius
 * may leave buildings without a height; those keep the assumed height. */
export async function fetchBag3dHeights(center:Place,radius:number,maxPages=30):Promise<Map<string,number>> {
 const [x,y]=toRD(center.lat,center.lon),r=radius+5;
 const bbox=[x-r,y-r,x+r,y+r].map(v=>v.toFixed(2)).join(',');
 const heights=new Map<string,number>();
 let url:string|undefined=`${BAG3D}?bbox=${bbox}&limit=50`;
 for(let page=0;url&&page<maxPages;page++){
  const data:{features?:{id?:string;CityObjects?:Record<string,{type?:string;attributes?:Record<string,unknown>}>}[];links?:{rel?:string;href?:string}[]}=JSON.parse(await webRequest(url,{accept:'application/json'}));
  for(const feature of data.features||[]){
   for(const [key,object] of Object.entries(feature.CityObjects||{})){
    if(object.type!=='Building')continue;
    const a=object.attributes||{};
    const roof=Number(a.b3_h_70p??a.b3_h_dak_70p),ground=Number(a.b3_h_maaiveld);
    const height=roof-ground;
    const id=String(a.identificatie||key).replace(/^NL\.IMBAG\.Pand\./,'');
    if(isFinite(height)&&height>0.5&&height<400)heights.set(id,Math.round(height*10)/10);
   }
  }
  url=data.links?.find(link=>link.rel==='next')?.href;
 }
 return heights;
}

/** Kadastrale percelen around a place, with their label and registered size. */
export async function fetchParcels(center:Place,radius:number):Promise<Parcel[]> {
 const features=await allFeatures(`${PARCELS}?f=json&limit=1000&bbox=${boxDegrees(center,radius)}`,10);
 const project=localProjection(center),out:Parcel[]=[];
 for(const feature of features){
  const p=feature.properties||{};
  const label=[p.kadastrale_gemeente_waarde,p.sectie,p.perceelnummer].filter(v=>v!==undefined&&v!==null&&v!=='').join(' ');
  for(const outer of outerRings(feature.geometry)){
   const points=ring(outer.map(([lon,lat])=>project(lat,lon)));
   if(points.length>=3&&near(points,radius*1.5))out.push({id:String(p.identificatie_lokaal_id||feature.id||label),points,label,area:Number(p.kadastrale_grootte_waarde)||0});
  }
 }
 return out;
}

/** The middle of a polygon (area centroid), for a label. */
export function centroid(points:Point[]):Point {
 const a=signedArea(points);
 if(Math.abs(a)<1e-9)return points[0];
 let cx=0,cy=0;
 for(let i=0;i<points.length;i++){const [x1,y1]=points[i],[x2,y2]=points[(i+1)%points.length],f=x1*y2-x2*y1;cx+=(x1+x2)*f;cy+=(y1+y2)*f}
 return [cx/(6*a),cy/(6*a)];
}

/** Colour classes for the plan: by building year or by use. Muted tones, readable on white. */
export type ColourBy='geen'|'bouwjaar'|'functie';
export const YEAR_CLASSES:{label:string;max:number;fill:string}[]=[
 {label:'voor 1900',max:1899,fill:'#5b5b5b'},
 {label:'1900–1944',max:1944,fill:'#828282'},
 {label:'1945–1974',max:1974,fill:'#a8a8a8'},
 {label:'1975–1999',max:1999,fill:'#c8c8c8'},
 {label:'2000 en later',max:9999,fill:'#e6e6e6'},
];
export const USE_CLASSES:{label:string;key:string;fill:string}[]=[
 {label:'Wonen',key:'woonfunctie',fill:'#d9c9a8'},
 {label:'Kantoor',key:'kantoorfunctie',fill:'#a9bccc'},
 {label:'Winkel',key:'winkelfunctie',fill:'#d4a9a0'},
 {label:'Bijeenkomst, onderwijs, zorg',key:'bijeenkomstfunctie|onderwijsfunctie|gezondheidszorgfunctie|logiesfunctie|celfunctie|sportfunctie',fill:'#b8c7a6'},
 {label:'Industrie, overig',key:'industriefunctie|overige gebruiksfunctie',fill:'#bdbdbd'},
 {label:'Gemengd',key:'gemengd',fill:'#c7b3cf'},
];
export const UNKNOWN_FILL='#ececec';

/** The use class of a building, or undefined when the BAG gives no use. */
export function useClassOf(b:Building) {
 const uses=(b.use||'').split(',').map(u=>u.trim()).filter(Boolean);
 if(!uses.length)return undefined;
 if(uses.length>1)return USE_CLASSES.find(c=>c.key==='gemengd');
 return USE_CLASSES.find(c=>c.key.split('|').includes(uses[0]))??USE_CLASSES.find(c=>c.key.startsWith('industriefunctie'));
}

export function buildingFill(b:Building,by:ColourBy):string|undefined {
 if(by==='bouwjaar')return b.year?YEAR_CLASSES.find(c=>b.year!<=c.max)!.fill:UNKNOWN_FILL;
 if(by==='functie')return useClassOf(b)?.fill??UNKNOWN_FILL;
 return undefined;
}

/** BGT surfaces (Basisregistratie Grootschalige Topografie, via PDOK, CC0): roads, pavements, verges,
 * green, unpaved ground and water as polygons with their holes. Only objects that are still valid. */
export const SURFACE_STYLE:Record<SurfaceKind,{label:string;fill:string;aci:number}>={
 rijbaan:{label:'Rijbaan',fill:'#d9d9d9',aci:8},
 fietspad:{label:'Fietspad',fill:'#e3cfc8',aci:14},
 voetpad:{label:'Voetpad',fill:'#ebebeb',aci:254},
 parkeren:{label:'Parkeren',fill:'#e0e0e0',aci:252},
 spoor:{label:'Spoor',fill:'#cfcfcf',aci:250},
 wegdeel:{label:'Overig wegdeel',fill:'#e6e6e6',aci:253},
 berm:{label:'Berm',fill:'#e3ead9',aci:82},
 groen:{label:'Groen',fill:'#dde6d3',aci:3},
 onverhard:{label:'Onverhard',fill:'#efe9dc',aci:42},
 water:{label:'Water',fill:'#c9d8e2',aci:5},
};
const BGT='https://api.pdok.nl/kadaster/bgt/ogc/v1/collections/';

function roadKind(functie:string):SurfaceKind {
 const f=functie.toLowerCase();
 if(f.startsWith('rijbaan')||f==='ov-baan'||f==='busbaan'||f==='baan voor vliegverkeer')return 'rijbaan';
 if(f.includes('fietspad'))return 'fietspad';
 if(f.includes('voetpad')||f==='voetgangersgebied'||f==='woonerf'||f==='ruiterpad')return 'voetpad';
 if(f.includes('parkeer'))return 'parkeren';
 if(f==='spoorbaan')return 'spoor';
 return 'wegdeel';
}

export async function fetchBgtSurfaces(center:Place,radius:number):Promise<Surface[]> {
 const project=localProjection(center),bbox=boxDegrees(center,radius);
 const collections:[string,(functie:string)=>SurfaceKind][]=[
  ['wegdeel',roadKind],['ondersteunendwegdeel',()=>'berm'],['begroeidterreindeel',()=>'groen'],['onbegroeidterreindeel',()=>'onverhard'],['waterdeel',()=>'water'],
 ];
 const pages=await Promise.all(collections.map(([name])=>allFeatures(`${BGT}${name}/items?f=json&limit=1000&bbox=${bbox}`,10)));
 const out:Surface[]=[];
 pages.forEach((features,i)=>{
  const kindOf=collections[i][1];
  for(const feature of features){
   const p=feature.properties||{};
   if(p.eind_registratie)continue;
   const functie=String(p.functie||p.fysiek_voorkomen||p.type||'');
   const polygons=feature.geometry?.type==='Polygon'?[feature.geometry.coordinates as number[][][]]:feature.geometry?.type==='MultiPolygon'?feature.geometry.coordinates as number[][][][]:[];
   for(const polygon of polygons){
    const rings=polygon.map(r=>r.map(([lon,lat])=>project(lat,lon))).filter(r=>r.length>=4).map(r=>r.slice(0,-1));
    if(rings.length&&rings[0].length>=3)out.push({kind:kindOf(functie),rings,functie});
   }
  }
 });
 return out;
}

/** The PDOK aerial photo (Beeldmateriaal Nederland, CC BY 4.0) of the square around a place, north up, in
 * Rijksdriehoek. Pixel size 8 cm where the image stays under 2500 pixels, coarser for a larger radius.
 * Returns the JPEG and the world file (.jgw) that places it in RD or in the local frame. */
export async function fetchAerial(center:Place,radius:number,offset:Point):Promise<{jpeg:Uint8Array;world:string;pixel:number;size:number}> {
 const [x,y]=toRD(center.lat,center.lon);
 const size=Math.min(2500,Math.max(256,Math.ceil(2*radius/0.08))),pixel=2*radius/size;
 const layer=pixel<0.2?'Actueel_orthoHR':'Actueel_ortho25';
 const url=`https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0?service=WMS&version=1.3.0&request=GetMap&layers=${layer}&styles=&crs=EPSG:28992&bbox=${[x-radius,y-radius,x+radius,y+radius].map(v=>v.toFixed(2)).join(',')}&width=${size}&height=${size}&format=image/jpeg`;
 const jpeg=await webBytes(url);
 // World file: pixel size x, rotation, rotation, -pixel size y, centre of the upper left pixel.
 const ox=offset[0]-radius+pixel/2,oy=offset[1]+radius-pixel/2;
 const world=[pixel,0,0,-pixel,ox,oy].map(v=>v.toFixed(6)).join('\r\n')+'\r\n';
 return {jpeg,world,pixel,size};
}

async function webBytes(url:string):Promise<Uint8Array> {
 const {isTauri,invoke}=await import('@tauri-apps/api/core');
 if(isTauri())return new Uint8Array(await invoke<ArrayBuffer>('web_bytes',{url}));
 const response=await fetch(url);
 if(!response.ok||!(response.headers.get('content-type')||'').startsWith('image/'))throw new Error('De dienst gaf geen afbeelding (code '+response.status+').');
 return new Uint8Array(await response.arrayBuffer());
}
