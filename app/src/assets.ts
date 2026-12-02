import manifest from '../../assets/index.json';
export interface Asset {id:string;name:string;category:string;material:string;status?:string;version?:number;localFolder?:string;dimensions?:string;preview?:string;rhino?:string;obj?:string}
export const assets:Asset[]=manifest;
export function filterAssets(items:Asset[],query:string,category:string){return items.filter(a=>(!category||a.category===category)&&[a.name,a.id,a.material,a.category].join(' ').toLowerCase().includes(query.trim().toLowerCase()))}
export function assetUrl(path:string){if(path.startsWith('blob:'))return path;return import.meta.env.BASE_URL+path.replace(/^assets\//,'')}
