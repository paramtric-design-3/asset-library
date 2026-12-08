import {webRequest,type Place} from './geo';

/** Basisregistratie Ondergrond (BRO), public REST services. Answers are XML. */
const BRO='https://publiek.broservices.nl/sr';
export type BroKind='CPT'|'BHR-GT';
const paths:Record<BroKind,string>={'CPT':'cpt/v1','BHR-GT':'bhrgt/v2'};
export const kindNames:Record<BroKind,string>={'CPT':'Sondering','BHR-GT':'Geotechnische boring'};

export type Investigation={id:string;kind:BroKind;lat:number;lon:number;depth:number|null;date:string};

const local=(element:Element)=>element.localName;
function first(root:Element|Document,name:string):Element|null {
 for(const element of root.getElementsByTagName('*'))if(local(element)===name)return element;
 return null;
}
function all(root:Element|Document,name:string):Element[] {return [...root.getElementsByTagName('*')].filter(element=>local(element)===name)}
const xml=(text:string)=>{
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.getElementsByTagName('parsererror').length)throw new Error('Het antwoord van de BRO is geen leesbare XML.');
 return doc;
};

/** Investigations registered since 2015 within the radius. One failing kind does not stop the other. */
export async function searchInvestigations(center:Place,radius:number):Promise<{rows:Investigation[];problems:string[]}> {
 const today=new Date().toISOString().slice(0,10);
 const body=JSON.stringify({registrationPeriod:{beginDate:'2015-01-01',endDate:today},area:{enclosingCircle:{center:{lat:center.lat,lon:center.lon},radius:radius/1000}}});
 const rows:Investigation[]=[],problems:string[]=[];
 await Promise.all((Object.keys(paths) as BroKind[]).map(async kind=>{
  try{
   const doc=xml(await webRequest(`${BRO}/${paths[kind]}/characteristics/searches?requestReference=asset-library`,{body,contentType:'application/json',accept:'application/xml'}));
   for(const item of all(doc,'dispatchDocument')){
    const id=first(item,'broId')?.textContent?.trim();
    const location=first(item,'standardizedLocation'),pos=location&&first(location,'pos')?.textContent?.trim().split(/\s+/).map(Number);
    if(!id||!pos||pos.length<2||pos.some(isNaN))continue;
    let depth:number|null=null;
    for(const field of ['finalDepth','finalSampleDepth','boredDepth']){const v=parseFloat(first(item,field)?.textContent||'');if(!isNaN(v)){depth=v;break}}
    const report=first(item,'researchReportDate'),date=(report&&first(report,'date')?.textContent)||report?.textContent||'';
    rows.push({id,kind,lat:pos[0],lon:pos[1],depth,date:date.trim().slice(0,10)});
   }
  }catch(error){problems.push(kindNames[kind]+'en: '+(error instanceof Error?error.message:String(error)))}
 }));
 rows.sort((a,b)=>a.id.localeCompare(b.id));
 return {rows,problems};
}

/** One measurement of a CPT: depth below the surface in metres, cone resistance qc in MPa,
 * local friction fs in MPa and friction ratio Rf in %. */
export type CptRow={depth:number;qc:number;fs:number|null;rf:number|null};
export type Cpt={rows:CptRow[];surface:number|null};
/** Soil layer of a borehole, depths below the surface in metres. */
export type SoilLayer={top:number;bottom:number;soil:string};
export type Borehole={layers:SoilLayer[];surface:number|null};

const NONE=-999999;
const val=(v:string|undefined)=>{const n=parseFloat(v??'');return isNaN(n)||n===NONE?null:n};

/** Measured values of a CPT. The BRO writes rows separated by ";" with 25 columns; used here:
 * 0 penetration length, 1 depth, 3 cone resistance, 18 local friction, 24 friction ratio. */
export async function fetchCpt(id:string):Promise<Cpt> {
 const doc=xml(await webRequest(`${BRO}/cpt/v1/objects/${encodeURIComponent(id)}`,{accept:'application/xml'}));
 const values=first(doc,'values')?.textContent?.trim()||'';
 const rows:CptRow[]=[];
 for(const line of values.split(';')){
  const c=line.split(',');if(c.length<4)continue;
  const depth=val(c[1])??val(c[0]),qc=val(c[3]);
  if(depth===null||qc===null)continue;
  const fs=val(c[18]);let rf=val(c[24]);
  if(rf===null&&fs!==null&&qc>0)rf=fs/qc*100;
  rows.push({depth:Math.abs(depth),qc,fs,rf});
 }
 rows.sort((a,b)=>a.depth-b.depth);
 return {rows,surface:surfaceLevel(doc)};
}

/** The surface in m NAP, when the BRO has it (deliveredVerticalPosition/offset). */
function surfaceLevel(doc:Document) {
 const position=first(doc,'deliveredVerticalPosition'),offset=position&&first(position,'offset');
 return val(offset?.textContent??undefined);
}

export async function fetchBorehole(id:string):Promise<Borehole> {
 const doc=xml(await webRequest(`${BRO}/bhrgt/v2/objects/${encodeURIComponent(id)}`,{accept:'application/xml'}));
 const layers:SoilLayer[]=[];
 for(const layer of all(doc,'layer')){
  const top=val(first(layer,'upperBoundary')?.textContent??undefined),bottom=val(first(layer,'lowerBoundary')?.textContent??undefined);
  if(top===null||bottom===null)continue;
  const soil=first(layer,'geotechnicalSoilName')?.textContent?.trim()||first(layer,'soilNameNEN5104')?.textContent?.trim()||'onbekend';
  layers.push({top,bottom,soil});
 }
 layers.sort((a,b)=>a.top-b.top);
 return {layers,surface:surfaceLevel(doc)};
}

/** "zwakZandigeKlei" becomes "zwak zandige klei". */
export const soilLabel=(code:string)=>code.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase();

/** Colour of a soil layer by its main soil type, after the usual colours in Dutch borehole logs. */
export function soilColour(code:string) {
 const s=code.toLowerCase(),main=(['veen','klei','leem','zand','grind'].map(word=>[word,s.lastIndexOf(word)] as const).filter(([,i])=>i>=0).sort((a,b)=>b[1]-a[1])[0]?.[0])||'';
 return ({veen:'#8a6a4a',klei:'#7f9a6a',leem:'#b8a77a',zand:'#e3cf7c',grind:'#c4b9a8'} as Record<string,string>)[main]||'#cccccc';
}
