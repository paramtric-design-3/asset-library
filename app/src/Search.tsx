import type {ReactNode} from 'react';
import {PageHeader} from './PageHeader';
import type {Asset} from './assets';
import {catalogueTitle} from './assets';
import {libraryLabel,type FileKind,type ImageKind,type SourceKind} from './sourceFolders';
import {matches,type FileItem,type ImageItem,type ToolItem} from './useLibraryIndex';
import {ToolTile} from './Tools';
import {TextureImage} from './Textures';
import {FileRow} from './Files';

const preview=8;

/** Results for one query across every library, each section linking to its full page. */
export function Search({query,objects,images,files,tools,renderObject,onOpen,onError}:{
 query:string;objects:Asset[];images:Record<ImageKind,ImageItem[]>;files:Record<FileKind,FileItem[]>;tools:ToolItem[];
 renderObject:(asset:Asset)=>ReactNode;onOpen:(kind:SourceKind)=>void;onError:(message:string)=>void;
}) {
 if(!query.trim())return <main className="search-results"><PageHeader eyebrow="Alle bibliotheken" title="Zoeken"/><p>Typ in het zoekveld om 3D objecten, 2D objecten, Materialen, Templates, Bronnen en Tools tegelijk te doorzoeken.</p></main>;
 const imageHits=(['objects2d','materials'] as const).map(kind=>({kind,hits:images[kind].filter(item=>matches(query,item.relative))}));
 const fileHits=(['templates','resources'] as const).map(kind=>({kind,hits:files[kind].filter(item=>matches(query,item.relative,item.extension))}));
 const toolHits=tools.filter(item=>matches(query,item.name,item.relative,item.description,item.category,...item.plugins));
 const total=objects.length+toolHits.length+imageHits.reduce((n,s)=>n+s.hits.length,0)+fileHits.reduce((n,s)=>n+s.hits.length,0);
 const heading=(kind:SourceKind,count:number)=><div className="search-section-head"><h2>{libraryLabel(kind)} <small>{count}</small></h2>{count>preview&&<button type="button" onClick={()=>onOpen(kind)}>Toon alle {count}</button>}</div>;
 return <main className="search-results">
  <PageHeader eyebrow="Alle bibliotheken" title={<>Zoeken <span className="title-muted">“{query.trim()}”</span></>}/>
  <p role="status">{total===1?'1 resultaat':total+' resultaten'} voor “{query.trim()}”</p>
  {objects.length>0&&<section>{heading('objects',objects.length)}<div className="catalogue-grid">{objects.slice(0,preview).map(renderObject)}</div></section>}
  {imageHits.filter(s=>s.hits.length).map(({kind,hits})=><section key={kind}>{heading(kind,hits.length)}<div className="catalogue-grid texture-grid">{hits.slice(0,preview).map(item=><button className="object" key={item.folder+'/'+item.relative} onClick={()=>onOpen(kind)}><TextureImage folder={item.folder} item={item}/><span className="label"><strong>{catalogueTitle(item.name)}</strong><small>{item.category}</small></span></button>)}</div></section>)}
  {fileHits.filter(s=>s.hits.length).map(({kind,hits})=><section key={kind}>{heading(kind,hits.length)}<ul className="file-list">{hits.slice(0,preview).map(item=><FileRow key={item.root+'/'+item.relative} item={item} onError={onError}/>)}</ul></section>)}
  {toolHits.length>0&&<section>{heading('tools',toolHits.length)}<div className="catalogue-grid texture-grid">{toolHits.slice(0,preview).map(item=><ToolTile key={item.root+'/'+item.relative} item={item} onOpen={()=>onOpen('tools')}/>)}</div></section>}
  {!total&&<p>Geen resultaten. Probeer een andere zoekterm.</p>}
 </main>;
}
