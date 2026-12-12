// Ported from the earlier Asset Library Schaduwstudie (sun.ts).
/** Position of the sun, after the low-precision formulas of the US Naval Observatory (about 0.01°).
 * Times are Dutch clock time: CET, and CEST between the last Sunday of March and the last Sunday of October. */

const rad=Math.PI/180;

function lastSunday(year:number,month:number){const d=new Date(Date.UTC(year,month+1,0));d.setUTCDate(d.getUTCDate()-d.getUTCDay());return d}

/** The moment in UTC for a Dutch date (yyyy-mm-dd) and minutes after midnight. */
export function dutchTime(date:string,minutes:number):Date {
 const [y,m,d]=date.split('-').map(Number);
 const winter=Date.UTC(y,m-1,d,0,minutes)-60*60000;
 const start=lastSunday(y,2).getTime()+60*60000,end=lastSunday(y,9).getTime()+60*60000;
 return new Date(winter>=start&&winter<end?winter-60*60000:winter);
}
export function isSummerTime(date:string){const t=dutchTime(date,12*60).getTime(),[y]=date.split('-').map(Number);return t>=lastSunday(y,2).getTime()&&t<lastSunday(y,9).getTime()}

/** Azimuth in degrees clockwise from north, altitude in degrees above the horizon. */
export type SunPosition={azimuth:number;altitude:number};

export function sunPosition(moment:Date,lat:number,lon:number):SunPosition {
 const d=moment.getTime()/86400000+2440587.5-2451545.0;
 const g=(357.529+0.98560028*d)*rad,q=280.459+0.98564736*d;
 const L=(q+1.915*Math.sin(g)+0.020*Math.sin(2*g))*rad,e=(23.439-0.00000036*d)*rad;
 const ra=Math.atan2(Math.cos(e)*Math.sin(L),Math.cos(L)),dec=Math.asin(Math.sin(e)*Math.sin(L));
 const gmst=((18.697374558+24.06570982441908*d)%24+24)%24;
 const ha=gmst*15*rad+lon*rad-ra,phi=lat*rad;
 const altitude=Math.asin(Math.sin(phi)*Math.sin(dec)+Math.cos(phi)*Math.cos(dec)*Math.cos(ha));
 const azimuth=Math.atan2(-Math.sin(ha),Math.tan(dec)*Math.cos(phi)-Math.sin(phi)*Math.cos(ha));
 return {azimuth:((azimuth/rad)%360+360)%360,altitude:altitude/rad};
}

/** Sunrise and sunset in minutes after midnight, Dutch time (sun's upper edge on the horizon, with refraction).
 * null for polar day or night. */
export function sunTimes(date:string,lat:number,lon:number):{rise:number;set:number}|null {
 const alt=(m:number)=>sunPosition(dutchTime(date,m),lat,lon).altitude+0.833;
 let rise:number|null=null,set:number|null=null;
 for(let m=0;m<24*60;m+=10){
  const a=alt(m),b=alt(m+10);
  const cross=()=>{let lo=m,hi=m+10;for(let i=0;i<20;i++){const mid=(lo+hi)/2;if((alt(mid)>0)===(a>0))lo=mid;else hi=mid}return (lo+hi)/2};
  if(a<=0&&b>0&&rise===null)rise=cross();
  if(a>0&&b<=0)set=cross();
 }
 return rise===null||set===null?null:{rise,set};
}

/** Shadow offset in metres per metre of height, on flat ground: the direction away from the sun. */
export function shadowVector(sun:SunPosition):[number,number]|null {
 if(sun.altitude<=0.5)return null;
 const length=1/Math.tan(sun.altitude*rad);
 return [-Math.sin(sun.azimuth*rad)*length,-Math.cos(sun.azimuth*rad)*length];
}

export const clock=(minutes:number)=>{const m=Math.round(minutes);return String(Math.floor(m/60)%24).padStart(2,'0')+':'+String(m%60).padStart(2,'0')};
