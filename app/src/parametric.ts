export type Params={length:number;width:number;height:number;thickness:number;modules:number;material:string};
export type Part=[number,number,number,number,number,number];
export type Family={name:string;kind:'parametric'|'modular';presets:Record<string,number[]>;defaults:Params};
const family=(name:string,kind:Family['kind'],presets:Family['presets'],v:number[]):Family=>({name,kind,presets,defaults:{length:v[0],width:v[1],height:v[2],thickness:v[3],modules:v[4],material:'Oak'}});
export const families:Record<string,Family>={
'001':family('Modular sofa','modular',{'2 seats':[1800,950,800,140,2],'3 seats':[2700,950,800,140,3],'4 seats':[3600,950,800,140,4]},[2700,950,800,140,3]),
'003':family('Dining table','parametric',{'4 seats':[1400,900,750,40,4],'6 seats':[1800,900,750,40,4],'8 seats':[2400,1000,750,40,4],'10 seats':[3000,1000,750,40,4]},[1800,900,750,40,4]),
'004':family('Coffee table','parametric',{'Small':[800,500,350,40,2],'Medium':[1200,750,400,60,2],'Large':[1500,900,420,60,2]},[1200,750,400,60,2]),
'006':family('Sideboard','modular',{'Small':[1200,450,750,20,2],'Medium':[1800,450,750,20,3],'Large':[2400,500,800,20,4]},[1800,450,750,20,3]),
'011':family('Bed','parametric',{'Single':[2000,900,1000,80,1],'Double':[2000,1400,1000,80,1],'Queen':[2000,1600,1000,80,1],'King':[2000,1800,1000,80,1],'Extra long':[2200,1800,1000,80,1]},[2000,1600,1000,80,1]),
'012':family('Desk','parametric',{'Small':[1200,600,750,30,4],'Medium':[1600,800,750,30,4],'Large':[2000,800,750,30,4]},[1600,800,750,30,4]),
'013':family('Round table','parametric',{'Small':[1000,1000,750,40,1],'Medium':[1200,1200,750,40,1],'Large':[1500,1500,750,40,1]},[1200,1200,750,40,1])};
export function validate(p:Params){return [p.length,p.width,p.height,p.thickness,p.modules].every(Number.isFinite)&&p.length>=500&&p.length<=6000&&p.width>=300&&p.width<=3000&&p.height>=250&&p.height<=2500&&p.thickness>=10&&p.thickness<=Math.min(200,p.height/3,p.width/4)&&Number.isInteger(p.modules)&&p.modules>=1&&p.modules<=8}
export function parts(id:string,p:Params):Part[]{if(!families[id]||!validate(p))throw Error('Invalid family or dimensions');const {length:l,width:w,height:h,thickness:t,modules:n}=p;const b=(x:number,y:number,z:number,a:number,d:number,c:number):Part=>[x,y,z,a,d,c];
if(id==='011')return [b(0,0,0,l+2*t,w+2*t,250),b(0,0,250,l,w,200),b(-l/2-t/2,0,0,t,w+2*t,h)];
if(id==='001'){const seat=h*.55;return [b(0,0,0,l,w,seat-t),b(0,w/2-t/2,seat-t,l,t,h-seat+t),...Array.from({length:n},(_,i)=>b(-l/2+(i+.5)*l/n,-t/2,seat-t,l/n-8,w-t,t))]}
if(id==='006')return [b(0,0,0,l,w,t),b(0,0,h-t,l,w,t),...Array.from({length:n+1},(_,i)=>b(-l/2+t/2+i*(l-t)/n,0,t,t,w,h-2*t)),...Array.from({length:n},(_,i)=>b(-l/2+(i+.5)*l/n,-w/2-t/2,t,l/n-4,t,h-2*t))];
return [b(0,0,h-t,l,w,t),...[-1,1].flatMap(x=>[-1,1].map(y=>b(x*(l/2-100),y*(w/2-100),0,70,70,h-t)))];}
export function obj(id:string,p:Params){if(!families[id]||!validate(p))throw Error('Invalid family or dimensions');let out='# Object Archive mm Z-up\n',i=1;
function mesh(v:number[][],f:number[][]){out+=v.map(a=>'v '+a.join(' ')).join('\n')+'\n'+f.map(a=>'f '+a.map(k=>k+i).join(' ')).join('\n')+'\n';i+=v.length}
if(id==='013'&&p.width!==p.length)throw Error('Round table requires equal diameters');
if(id==='013'){for(const [r,z,h] of [[p.length/2,p.height-p.thickness,p.thickness],[p.length*.16,0,p.height-p.thickness]]){const n=64,v=Array.from({length:2*n},(_,k)=>[r*Math.cos(k%n*2*Math.PI/n),r*Math.sin(k%n*2*Math.PI/n),z+(k>=n?h:0)]);mesh(v,[Array.from({length:n},(_,k)=>n-1-k),Array.from({length:n},(_,k)=>n+k),...Array.from({length:n},(_,k)=>[k,(k+1)%n,(k+1)%n+n,k+n])])}}else for(const [x,y,z,l,w,h] of parts(id,p)){mesh([[0,0,0],[l,0,0],[l,w,0],[0,w,0],[0,0,h],[l,0,h],[l,w,h],[0,w,h]].map(a=>[a[0]+x-l/2,a[1]+y-w/2,a[2]+z]),[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])}return out}
