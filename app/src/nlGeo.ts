import {DEFAULT_HEIGHT,localProjection,ring,signedArea,toRD,webRequest,type Building,type Parcel,type Place,type Point} from './geo';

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

export function buildingFill(b:Building,by:ColourBy):string|undefined {
 if(by==='bouwjaar')return b.year?YEAR_CLASSES.find(c=>b.year!<=c.max)!.fill:UNKNOWN_FILL;
 if(by==='functie'){
  const uses=(b.use||'').split(',').map(u=>u.trim()).filter(Boolean);
  if(!uses.length)return UNKNOWN_FILL;
  if(uses.length>1)return USE_CLASSES.find(c=>c.key==='gemengd')!.fill;
  return USE_CLASSES.find(c=>c.key.split('|').includes(uses[0]))?.fill??UNKNOWN_FILL;
 }
 return undefined;
}
