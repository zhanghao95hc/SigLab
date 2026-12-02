export function SchematicSelectionActions(p:{device?:string;net?:string;canProbe:boolean;canCalculate:boolean;disabledReason?:string;hasOperatingPoint:boolean;onProperties:()=>void;onOperatingPoint:()=>void;onWave:()=>void;onPositive:()=>void;onCalculation:()=>void}){
 if(!p.device&&!p.net)return null;
 return <div className="sch-selection-actions" role="group" aria-label="选中对象操作">
  {p.device&&<button onClick={p.onProperties}>编辑 {p.device} 属性</button>}
  {p.hasOperatingPoint&&<button onClick={p.onOperatingPoint}>查看直流工作点</button>}
  {p.net&&<><button disabled={!p.canProbe} title={!p.canProbe?p.disabledReason:undefined} onClick={p.onWave}>添加 {p.net} 波形</button>
   <button disabled={!p.canProbe} title={!p.canProbe?p.disabledReason:undefined} onClick={p.onPositive}>设为差分正端</button>
   <button disabled={!p.canCalculate} title={!p.canCalculate?p.disabledReason:undefined} onClick={p.onCalculation}>新建计算器表达式</button></>}
 </div>;
}
