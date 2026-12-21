// History only. The insert trigger and live kp_state always receive the original JSON.
const marker='{"_kpGzipV1":"';
const limit=2_000_000;
export async function readSnapshot(raw:string):Promise<string>{
 if(!raw.startsWith(marker))return raw;
 const { _kpGzipV1, size }=JSON.parse(raw);
 if(!Number.isSafeInteger(size)||size<2||size>limit||typeof _kpGzipV1!=='string'||_kpGzipV1.length>limit)
  throw Error('Invalid KP snapshot header');
 const bytes=Uint8Array.from(atob(_kpGzipV1),c=>c.charCodeAt(0));
 const stream=new DecompressionStream('gzip');
 const reader=stream.readable.getReader();
 const writer=stream.writable.getWriter();
 const written=writer.write(bytes).then(()=>writer.close());
 const output=new Uint8Array(size);
 let offset=0;
 const drain=async()=>{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(value.byteLength>size-offset){
    await reader.cancel();
    throw Error('Oversized KP snapshot');
   }
   output.set(value,offset);
   offset+=value.byteLength;
  }
 };
 await Promise.all([written,drain()]);
 if(offset!==size)throw Error('Truncated KP snapshot');
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(output);
 if(!text.startsWith('{')||text.startsWith(marker))throw Error('Invalid KP snapshot body');
 return text;
}
