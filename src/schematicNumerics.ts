// Only trusted fixtures choose these settings; HTTP schematic payloads cannot.
export type SchematicNumerics = { reltol?:number; abstol?:number; chgtol?:number; trtol?:number };
export function withSchematicNumerics(netlist:string,numerics:SchematicNumerics) {
 const limits:Record<keyof SchematicNumerics,[number,number]>={reltol:[1e-12,1e-2],abstol:[1e-20,1e-6],chgtol:[1e-24,1e-8],trtol:[.1,100]};
 if(!numerics||typeof numerics!=='object'||Array.isArray(numerics))throw Error('仿真数值选项格式无效');
 const entries=Object.entries(numerics);
 for(const [key,value]of entries){
  if(!Object.hasOwn(limits,key))throw Error('未知仿真数值选项：'+key);
  const [min,max]=limits[key as keyof SchematicNumerics];
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw Error('仿真数值选项 '+key+' 超出范围');
 }
 if(!/^\.options\s/m.test(netlist))throw Error('网表缺少仿真数值设置行');
 return netlist.replace(/^\.options\s+([^\r\n]*)/m,(_line,body:string)=>{
  const options=new Map(body.trim().split(/\s+/).map(token=>{const at=token.indexOf('=');return at<0?[token.toLowerCase(),null]:[token.slice(0,at).toLowerCase(),token.slice(at+1)];}));
  for(const [key,value]of entries)options.set(key,String(value));
  return '.options '+[...options].map(([key,value])=>value===null?key:key+'='+value).join(' ');
 });
}
