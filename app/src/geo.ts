import {isTauri,invoke} from '@tauri-apps/api/core';

/** A place on earth in degrees (WGS84), with a name to show. */
export type Place={lat:number;lon:number;name:string};
export type Point=[number,number];

/** Amsterdam, Dam: the starting point when nothing has been chosen yet. */
export const defaultPlace:Place={lat:52.3731,lon:4.8926,name:'Dam, Amsterdam'};

/** Asks one of the allowed services for data. In the desktop app the request runs in Rust (no CORS);
 * in a browser it is a plain fetch. */
export async function webRequest(url:string,init:{body?:string;contentType?:string;accept?:string}={}):Promise<string> {
 if(isTauri())return invoke<string>('web_request',{url,body:init.body??null,contentType:init.contentType??null,accept:init.accept??null});
 const headers:Record<string,string>={};
 if(init.contentType)headers['Content-Type']=init.contentType;
 if(init.accept)headers.Accept=init.accept;
 const response=await fetch(url,{method:init.body===undefined?'GET':'POST',body:init.body,headers});
 const text=await response.text();
 if(!response.ok)throw new Error('De dienst gaf foutcode '+response.status+': '+text.slice(0,300));
 return text;
}

/** Addresses, streets and places in the Netherlands, from the PDOK Locatieserver. */
export async function searchPlaces(query:string):Promise<Place[]> {
 const url='https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?rows=6&fl=weergavenaam,centroide_ll&q='+encodeURIComponent(query);
 const data=JSON.parse(await webRequest(url,{accept:'application/json'}));
 const docs:{weergavenaam?:string;centroide_ll?:string}[]=data?.response?.docs||[];
 return docs.flatMap(doc=>{
  const match=/POINT\(([-\d.]+) ([-\d.]+)\)/.exec(doc.centroide_ll||'');
  return match&&doc.weergavenaam?[{lon:+match[1],lat:+match[2],name:doc.weergavenaam}]:[];
 });
}

/** "52.37, 4.89" or "52.37 4.89" as a place; null when the text is not a pair of coordinates. */
export function parseCoordinates(text:string):Place|null {
 let parts=text.trim().split(/\s*;\s*|,\s+|\s+/);
 if(parts.length===1)parts=parts[0].split(',');
 if(parts.length!==2||!parts.every(part=>/^-?\d+([.,]\d+)?$/.test(part)))return null;
 const [lat,lon]=parts.map(part=>+part.replace(',','.'));
 if(!(Math.abs(lat)<=90&&Math.abs(lon)<=180))return null;
 return {lat,lon,name:lat.toFixed(5)+', '+lon.toFixed(5)};
}

/** Metres east and north of the centre. A flat projection: within a few kilometres the error stays under 0.1 %. */
export function localProjection(center:Place) {
 const kx=Math.cos(center.lat*Math.PI/180)*111320,ky=110540;
 return (lat:number,lon:number):Point=>[(lon-center.lon)*kx,(lat-center.lat)*ky];
}

/** WGS84 to Rijksdriehoekscoördinaten (EPSG:28992) with the approximation of Schreutelkamp and Strang van Hees.
 * Accurate to about one metre in the Netherlands; for a survey-grade position RDNAPTRANS is needed. */
export function toRD(lat:number,lon:number):Point {
 const dp=0.36*(lat-52.15517440),dl=0.36*(lon-5.38720621);
 const x=155000+190094.945*dl-11832.228*dp*dl-114.221*dp*dp*dl-32.391*dl**3-0.705*dp-2.340*dp**3*dl-0.608*dp*dl**3-0.008*dl*dl+0.148*dp*dp*dl**3;
 const y=463000+309056.544*dp+3638.893*dl*dl+73.077*dp*dp-157.984*dp*dl*dl+59.788*dp**3+0.433*dl-6.439*dp*dp*dl*dl-0.032*dp*dl+0.092*dl**4-0.054*dp*dl**4;
 return [x,y];
}

/** How coordinates are written in an export: metres around the centre, or Rijksdriehoek. */
export type Frame='lokaal'|'rd';
export function frameOffset(center:Place,frame:Frame):Point {return frame==='rd'?toRD(center.lat,center.lon):[0,0]}

/** OpenStreetMap: buildings with a height, roads and water around a point. */
export type Building={id:number|string;points:Point[];height:number;heightSource:'tag'|'lagen'|'standaard'|'3dbag';name:string;year?:number;use?:string};
export type Road={id:number;points:Point[];kind:string;name:string};
/** A cadastral parcel (Kadaster): outline, label such as "Amsterdam M 1234" and size in m². */
export type Parcel={id:string;points:Point[];label:string;area:number};
/** A BGT surface: a polygon with holes (first ring outer) and its kind. */
export type SurfaceKind='rijbaan'|'fietspad'|'voetpad'|'parkeren'|'spoor'|'wegdeel'|'berm'|'groen'|'onverhard'|'water';
export type Surface={kind:SurfaceKind;rings:Point[][];functie:string};
export type Surroundings={buildings:Building[];roads:Road[];water:Point[][];green:Point[][];trees:Point[];parcels?:Parcel[];surfaces?:Surface[];buildingSource?:'osm'|'bag'};

export const STOREY=3,DEFAULT_HEIGHT=9;
const OVERPASS=['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'];

function heightOf(tags:Record<string,string>):{height:number;source:Building['heightSource']} {
 for(const key of ['height','building:height']){
  const value=parseFloat((tags[key]||'').replace(',','.'));
  if(value>0&&value<1000)return {height:value,source:'tag'};
 }
 const levels=parseFloat(tags['building:levels']||'');
 if(levels>0&&levels<300)return {height:levels*STOREY+(parseFloat(tags['roof:levels']||'')||0)*STOREY,source:'lagen'};
 return {height:DEFAULT_HEIGHT,source:'standaard'};
}

/** Area with sign: positive when the points run anticlockwise. */
export function signedArea(points:Point[]) {
 let area=0;for(let i=0;i<points.length;i++){const [x1,y1]=points[i],[x2,y2]=points[(i+1)%points.length];area+=x1*y2-x2*y1}
 return area/2;
}

/** A closed ring without the repeated last point, anticlockwise. */
export function ring(points:Point[]):Point[] {
 const open=points.length>1&&points[0][0]===points[points.length-1][0]&&points[0][1]===points[points.length-1][1]?points.slice(0,-1):points;
 return signedArea(open)<0?open.slice().reverse():open;
}

type OsmElement={type:string;id:number;lat?:number;lon?:number;tags?:Record<string,string>;geometry?:{lat:number;lon:number}[];members?:{type:string;role:string;geometry?:{lat:number;lon:number}[]}[]};

export async function fetchSurroundings(center:Place,radius:number):Promise<Surroundings> {
 const r=Math.round(radius),at=`(around:${r},${center.lat},${center.lon})`;
 const query=`[out:json][timeout:90];(way["building"]${at};relation["building"]["type"="multipolygon"]${at};way["highway"]${at};way["natural"="water"]${at};way["waterway"="riverbank"]${at};node["natural"="tree"]${at};way["leisure"~"^(park|garden)$"]${at};way["landuse"~"^(grass|forest|meadow|village_green|recreation_ground)$"]${at};way["natural"="wood"]${at};);out geom;`;
 let text='',lastError:unknown=null;
 for(const url of OVERPASS){
  try{text=await webRequest(url,{body:'data='+encodeURIComponent(query),contentType:'application/x-www-form-urlencoded',accept:'application/json'});break}
  catch(error){lastError=error}
 }
 if(!text)throw lastError;
 const data:{elements?:OsmElement[]}=JSON.parse(text);
 const project=localProjection(center);
 const toPoints=(geometry:{lat:number;lon:number}[])=>geometry.map(node=>project(node.lat,node.lon));
 const result:Surroundings={buildings:[],roads:[],water:[],green:[],trees:[],buildingSource:'osm'};
 for(const element of data.elements||[]){
  const tags=element.tags||{};
  if(tags.building){
   const outers=element.type==='relation'?(element.members||[]).filter(m=>m.role==='outer'&&m.geometry).map(m=>m.geometry!):element.geometry?[element.geometry]:[];
   const {height,source}=heightOf(tags);
   for(const outer of outers){
    if(outer.length<4)continue;
    const points=ring(toPoints(outer));
    if(points.length>=3&&Math.abs(signedArea(points))>1)result.buildings.push({id:element.id,points,height,heightSource:source,name:tags.name||[tags['addr:street'],tags['addr:housenumber']].filter(Boolean).join(' ')});
   }
  }else if(tags.highway&&element.geometry&&element.geometry.length>1){
   result.roads.push({id:element.id,points:toPoints(element.geometry),kind:tags.highway,name:tags.name||''});
  }else if(element.type==='node'){
   if(tags.natural==='tree'&&element.lat!==undefined&&element.lon!==undefined)result.trees.push(project(element.lat,element.lon));
  }else if(element.geometry&&element.geometry.length>3){
   const isWater=tags.natural==='water'||tags.waterway==='riverbank';
   (isWater?result.water:result.green).push(ring(toPoints(element.geometry)));
  }
 }
 return result;
}

/** Road types drawn wider in the plan, in metres. Footpaths and the like are thin lines. */
export function roadWidth(kind:string) {
 return ({motorway:12,trunk:10,primary:9,secondary:8,tertiary:7,residential:6,unclassified:5,living_street:5,service:4,pedestrian:4} as Record<string,number>)[kind]||2;
}

/** Ear clipping for a simple polygon (anticlockwise): triangles as index triples. Enough for building outlines. */
export function triangulate(points:Point[]):[number,number,number][] {
 const index=points.map((_,i)=>i),out:[number,number,number][]=[];
 const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const inside=(p:Point,a:Point,b:Point,c:Point)=>cross(a,b,p)>=0&&cross(b,c,p)>=0&&cross(c,a,p)>=0;
 let guard=0;
 while(index.length>3&&guard++<10000){
  let clipped=false;
  for(let i=0;i<index.length;i++){
   const ia=index[(i+index.length-1)%index.length],ib=index[i],ic=index[(i+1)%index.length];
   const a=points[ia],b=points[ib],c=points[ic];
   if(cross(a,b,c)<=1e-9)continue;
   if(index.some(j=>j!==ia&&j!==ib&&j!==ic&&inside(points[j],a,b,c)))continue;
   out.push([ia,ib,ic]);index.splice(i,1);clipped=true;break;
  }
  if(!clipped)break;
 }
 if(index.length===3)out.push([index[0],index[1],index[2]]);
 else if(index.length>3)for(let i=1;i<index.length-1;i++)out.push([index[0],index[i],index[i+1]]);
 return out;
}
