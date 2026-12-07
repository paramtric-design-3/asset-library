import {metadata} from './catalogue';
import {families} from './parametric';
import {objectCategory} from './objectCategory';
import manifest from '../../assets/index.json';
export interface Asset {owned?:boolean;id:string;name:string;category:string;material:string;status?:string;version?:number;localFolder?:string;linked?:boolean;upAxis?:'Y'|'Z';dimensions?:string;preview?:string;rhino?:string;obj?:string;group?:string;subcategory?:string;brand?:string;collection?:string;license?:string;source?:string}
export const assets:Asset[]=manifest;
const aliases:Record<string,string>={'001':'bank sofa couch zitbank','002':'fauteuil lounge chair stoel','003':'eettafel dining table tafel','004':'salontafel coffee table tafel','005':'hanglamp pendant light verlichting','006':'kast dressoir sideboard cabinet','007':'eetkamerstoel dining chair stoel','008':'vloerlamp floor lamp verlichting','009':'vaas vase vessel keramiek','010':'kruk stool poef','011':'bed matras mattress','012':'bureau desk werktafel','013':'ronde tafel round table diameter'};
const translations:Record<string,string>={eiken:'oak',eikenhout:'oak',walnoot:'walnut',hout:'oak walnut wood',steen:'stone travertine',zwart:'black',keramiek:'ceramic',stof:'upholstery',parametrisch:'parametric',modulair:'modular',tafels:'table',stoelen:'chair',bedden:'bed',kasten:'cabinet',lampen:'lamp light'};
const normalize=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
export function assetKind(a:Asset){return (!a.localFolder&&families[a.id]?.kind)||'static'}
export function filterAssets(items:Asset[],query:string,category:string,material='',kind=''){const terms=normalize(query).split(' ').filter(Boolean);return items.filter(a=>{if(category&&objectCategory(a)!==category||material&&a.material!==material||kind&&assetKind(a)!==kind)return false;const f=!a.localFolder?families[a.id]:undefined;const text=normalize([a.name,a.id,a.material,a.category,objectCategory(a),metadata(a).group,metadata(a).subcategory,metadata(a).brand,metadata(a).collection,a.dimensions,a.status,a.obj?'obj':'',a.rhino?'3dm':'',assetKind(a),!a.localFolder?aliases[a.id]:'',f?Object.keys(f.presets).join(' '):'',f?Object.values(f.presets).flat().join(' ')+' mm':''].filter(Boolean).join(' '));return terms.every(t=>(translations[t]||t).split(' ').some(word=>text.includes(word)))})}
export function assetUrl(path:string){if(path.startsWith('blob:'))return path;return import.meta.env.BASE_URL+path.replace(/^assets\//,'')}

export function catalogueTitle(name:string){
 const title=name.replace(/_+/g,' ').replace(/\s+/g,' ').trim();
 if(title!==title.toUpperCase()||!name.includes('_'))return title||name;
 return title.split(' ').map(word=>word.length<=2?word:word[0]+word.slice(1).toLowerCase()).join(' ');
}
