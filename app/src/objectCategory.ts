import type {Asset} from './assets';

/** Dutch categories for 3D objects, each with the words in a name that point to it (English and Dutch). */
const categories:[string,string[]][]=[
 ['Verlichting',['lamp','lampen','lamps','light','lights','lighting','pendant','chandelier','sconce','luminaire','lantern','spotlight','spot','spots','verlichting','luchter','kroonluchter','lantaarn']],
 ['Banken',['sofa','sofas','couch','couches','settee','loveseat','bench','benches','bank','banken','zitbank','daybed']],
 ['Stoelen',['chair','chairs','armchair','armchairs','stool','stools','ottoman','pouf','poef','seat','seats','seating','stoel','stoelen','fauteuil','fauteuils','kruk','krukken']],
 ['Tafels',['table','tables','desk','desks','tafel','tafels','bureau','bureaus','console']],
 ['Kasten',['cabinet','cabinets','cupboard','cupboards','wardrobe','wardrobes','sideboard','sideboards','dresser','dressers','shelf','shelves','shelving','bookcase','bookcases','bookshelf','bookshelves','rack','racks','drawer','drawers','storage','nightstand','credenza','locker','kast','kasten','dressoir','commode','rek','plank']],
 ['Bedden',['bed','beds','bunk','crib','cot','mattress','bedden','matras','wieg']],
 ['Keuken',['kitchen','oven','fridge','refrigerator','stove','cooktop','hob','dishwasher','microwave','hood','keuken','koelkast','fornuis','afzuigkap','vaatwasser','magnetron']],
 ['Sanitair',['toilet','toilets','wc','basin','washbasin','bath','bathtub','tub','shower','sink','faucet','tap','bidet','urinal','sanitair','wastafel','douche','bad','kraan']],
 ['Planten',['plant','plants','tree','trees','flower','flowers','bush','shrub','shrubs','grass','cactus','planter','hedge','planten','boom','bomen','bloem','bloemen','struik','haag']],
 ['Decoratie',['book','books','vase','vases','vessel','vessels','decor','decoration','frame','frames','mirror','mirrors','clock','sculpture','art','artwork','painting','poster','candle','candles','bowl','bowls','tray','pillow','pillows','cushion','cushions','rug','rugs','carpet','curtain','curtains','blanket','throw','boek','boeken','vaas','vazen','spiegel','klok','beeld','schilderij','kaars','schaal','kussen','kussens','kleed','gordijn','deken','decoratie']],
 ['Apparatuur',['tv','television','monitor','computer','laptop','speaker','speakers','printer','radiator','televisie']],
 ['Mensen',['person','persons','people','human','humans','man','men','woman','women','girl','girls','boy','boys','child','children','kid','kids','couple','family','figure','figures','mens','mensen','vrouw','vrouwen','kind','kinderen','meisje','jongen','stel','gezin']],
 ['Voertuigen',['car','cars','bike','bicycle','scooter','vehicle','auto','fiets','fietsen']],
 ['Bouwdelen',['door','doors','window','windows','stair','stairs','staircase','railing','column','deur','deuren','raam','ramen','trap','trappen','kolom','balustrade']],
];

/** The category used when a name gives no match. */
export const otherCategory='Overig';

/** Every category name in the order of the menu, with Overig last. */
export const objectCategories=[...categories.map(([name])=>name),otherCategory];

const byWord=new Map(categories.flatMap(([name,words])=>words.map(word=>[word,name] as const)));
// Longest words first, so compounds such as "eettafel" or "bookshelf" find the longest ending.
const endings=[...byWord.keys()].filter(word=>word.length>=4).sort((a,b)=>b.length-a.length);

/** The words of a name in lower case, split on spaces, symbols, digits and camelCase. */
export function words(name:string) {
 return name.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').split(/[^a-z]+/).filter(Boolean);
}

function wordCategory(word:string) {
 const exact=byWord.get(word);
 if(exact)return exact;
 const ending=endings.find(end=>word.length>end.length&&word.endsWith(end));
 return ending?byWord.get(ending):undefined;
}

/** The category named by the nearest folder of a model path, if any folder is named after one. */
export function categoryFolder(path?:string) {
 if(!path)return undefined;
 const folders=path.split(/[\\/]/).slice(0,-1);
 for(let i=folders.length-1;i>=0;i--){const found=objectCategories.find(name=>name.toLowerCase()===folders[i].toLowerCase());if(found)return found}
 return undefined;
}

/**
 * The category of an object, read from its folder or else its name. The last word that matches wins,
 * because the main noun comes last: "Coffee Table" is a table and "Table Lamp" a lamp.
 * Without a match the object falls in Overig.
 */
export function objectCategory(asset:Pick<Asset,'name'>&{obj?:string;rhino?:string;category?:string}) {
 // A category set in the metadata file next to the model goes first.
 const named=asset.category&&objectCategories.find(name=>name.toLowerCase()===asset.category!.toLowerCase());
 if(named)return named;
 // A model in a folder named after a category (3D objecten\Stoelen\…, as Hernoemen en sorteren lays it out) takes that category.
 const fromFolder=categoryFolder(asset.obj||asset.rhino);
 if(fromFolder)return fromFolder;
 const list=words(asset.name);
 for(let i=list.length-1;i>=0;i--){const found=wordCategory(list[i]);if(found)return found}
 return otherCategory;
}

/** True when a name mentions people; for 2D cut-outs that wins over the other words ("Woman with a Chair" is a person). */
export function mentionsPeople(name:string) {
 return words(name).some(word=>byWord.get(word)==='Mensen');
}
