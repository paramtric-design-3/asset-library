/** Image files written in the app itself: PNG and JPEG from the canvas with the resolution (dpi) set in the file,
 * an uncompressed TIFF and a PDF with one lossless page per picture. No upload, no extra library. */

export type Picture={width:number;height:number;rgba:Uint8ClampedArray;canvas:HTMLCanvasElement};

const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&0xff]^(c>>>8);return (c^0xffffffff)>>>0}

const blob=(canvas:HTMLCanvasElement,type:string,quality?:number)=>new Promise<Uint8Array>((resolve,reject)=>canvas.toBlob(b=>b?b.arrayBuffer().then(buffer=>resolve(new Uint8Array(buffer)),reject):reject(new Error('Het beeld kon niet worden gemaakt.')),type,quality));

/** PNG with a pHYs chunk, so programs read the resolution. */
export async function toPng(picture:Picture,dpi:number) {
 const png=await blob(picture.canvas,'image/png');
 const ppm=Math.round(dpi/0.0254),chunk=new Uint8Array(21),view=new DataView(chunk.buffer);
 view.setUint32(0,9);chunk.set([0x70,0x48,0x59,0x73],4);view.setUint32(8,ppm);view.setUint32(12,ppm);chunk[16]=1;
 view.setUint32(17,crc32(chunk.subarray(4,17)));
 const at=8+25;// signature + IHDR (length, type, 13 bytes data, crc)
 const out=new Uint8Array(png.length+21);out.set(png.subarray(0,at));out.set(chunk,at);out.set(png.subarray(at),at+21);
 return out;
}

/** JPEG with the density in the JFIF header set to the resolution. */
export async function toJpeg(picture:Picture,dpi:number,quality:number) {
 const jpeg=await blob(picture.canvas,'image/jpeg',quality);
 // FF D8, FF E0, length, "JFIF\0", version (2), units, x density, y density
 if(jpeg[2]===0xff&&jpeg[3]===0xe0&&String.fromCharCode(...jpeg.subarray(6,10))==='JFIF'){
  const view=new DataView(jpeg.buffer,jpeg.byteOffset);jpeg[13]=1;view.setUint16(14,Math.round(dpi));view.setUint16(16,Math.round(dpi));
 }
 return jpeg;
}

/** Baseline TIFF, RGB, 8 bit, uncompressed, with X and Y resolution. */
export function toTiff(picture:Picture,dpi:number) {
 const {width,height,rgba}=picture,pixels=width*height*3,entries=11,ifd=8,ifdSize=2+entries*12+4;
 const extra=ifd+ifdSize,bitsAt=extra,resAt=extra+6,dataAt=resAt+16;
 const out=new Uint8Array(dataAt+pixels),view=new DataView(out.buffer);
 out.set([0x49,0x49]);view.setUint16(2,42,true);view.setUint32(4,ifd,true);
 view.setUint16(ifd,entries,true);
 let p=ifd+2;
 const tag=(id:number,type:number,count:number,value:number)=>{view.setUint16(p,id,true);view.setUint16(p+2,type,true);view.setUint32(p+4,count,true);if(type===3&&count===1)view.setUint16(p+8,value,true);else view.setUint32(p+8,value,true);p+=12};
 tag(256,4,1,width);tag(257,4,1,height);tag(258,3,3,bitsAt);tag(259,3,1,1);tag(262,3,1,2);tag(273,4,1,dataAt);
 tag(277,3,1,3);tag(278,4,1,height);tag(279,4,1,pixels);tag(282,5,1,resAt);tag(283,5,1,resAt+8);
 view.setUint32(p,0,true);
 view.setUint16(bitsAt,8,true);view.setUint16(bitsAt+2,8,true);view.setUint16(bitsAt+4,8,true);
 view.setUint32(resAt,Math.round(dpi),true);view.setUint32(resAt+4,1,true);view.setUint32(resAt+8,Math.round(dpi),true);view.setUint32(resAt+12,1,true);
 // tag 296 (resolution unit) defaults to inch, so it is left out.
 for(let i=0,o=dataAt;i<width*height;i++,o+=3){out[o]=rgba[i*4];out[o+1]=rgba[i*4+1];out[o+2]=rgba[i*4+2]}
 return out;
}

async function deflate(bytes:Uint8Array) {
 const stream=new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
 return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A PDF with one page per picture, the page as large as the picture at the resolution. Lossless (Flate). */
export async function toPdf(pictures:Picture[],dpi:number) {
 const enc=new TextEncoder(),parts:Uint8Array[]=[],offsets:number[]=[];let length=0;
 const push=(chunk:Uint8Array|string)=>{const b=typeof chunk==='string'?enc.encode(chunk):chunk;parts.push(b);length+=b.length};
 const object=(n:number,body:(Uint8Array|string)[])=>{offsets[n]=length;push(n+' 0 obj\n');for(const b of body)push(b);push('\nendobj\n')};
 push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
 const count=pictures.length,pageIds=pictures.map((_,i)=>3+i*3);
 object(1,['<< /Type /Catalog /Pages 2 0 R >>']);
 object(2,[`<< /Type /Pages /Kids [${pageIds.map(id=>id+' 0 R').join(' ')}] /Count ${count} >>`]);
 for(let i=0;i<count;i++){
  const {width,height,rgba}=pictures[i],rgb=new Uint8Array(width*height*3);
  for(let k=0;k<width*height;k++){rgb[k*3]=rgba[k*4];rgb[k*3+1]=rgba[k*4+1];rgb[k*3+2]=rgba[k*4+2]}
  const data=await deflate(rgb),w=(width/dpi*72).toFixed(2),h=(height/dpi*72).toFixed(2),id=pageIds[i];
  const content=`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
  object(id,[`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id+1} 0 R >> >> /Contents ${id+2} 0 R >>`]);
  object(id+1,[`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${data.length} >>\nstream\n`,data,'\nendstream']);
  object(id+2,[`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
 }
 const size=3+count*3,xref=length;
 push(`xref\n0 ${size}\n0000000000 65535 f \n`+Array.from({length:size-1},(_,i)=>String(offsets[i+1]).padStart(10,'0')+' 00000 n \n').join(''));
 push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
 const out=new Uint8Array(length);let o=0;for(const b of parts){out.set(b,o);o+=b.length}
 return out;
}
