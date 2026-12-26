import { signalStyle } from '../signalStyle';
import { FailureEvidence } from './FailureEvidence';
import { attemptEvidence } from '../attemptEvidence.ts';
import { fittedView,zoomView,clampToCanvas,initialView,type View } from '../workbenchViewport';
import { SchematicSelectionActions } from './SchematicSelectionActions';
import { WorkbenchResources } from './WorkbenchResources';
import { calculatorExample, calculatorExamples, type CalculatorExample } from '../calculatorExamples';
import { foldedWorkbenchSetup } from '../foldedWorkbench';
import { lazy,Suspense,useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useResultBrowserWindow } from '../useResultBrowserWindow';
import { ResultBrowser,type ResultView } from './ResultBrowser';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import type { CalcDefinition } from '../waveCalculationSpec';
import { defaultResultBrowserSettings,resultBrowserSettingsKey,validateResultBrowserSettings } from '../resultBrowserSettings';
import { ArrowLeft, Boxes, Cpu, Microchip, Diff, LoaderCircle, Tag, Activity, Calculator, CircuitBoard, FolderOpen, Settings2, TerminalSquare, SlidersHorizontal, Play, Focus, PanelLeft, PanelRight, MousePointer2, Cable, Hand, Undo2, Redo2, ZoomIn, ZoomOut, Maximize2, Crosshair } from 'lucide-react';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { compileSchematic, deviceNames, localPins, newDevice, parseEngineering, pins, pinKey, schematicExample, validateSchematic, validLabelName } from '../schematic';
import type { Schematic, Device, DeviceKind, Terminal, CircuitResult, Analysis, Wire, Position, NetLabel, SubcircuitDefinition } from '../schematic';
import { cellParameterTargets, symbolSize, validateSubcircuitDefinitions } from '../schematic';
import { placeLibraryCell, replaceLibraryCell } from '../schematicSubcircuits';
import { HierarchyEditBar } from './HierarchyEditBar';
import { findEditInstances, openCellDraft, rebindHierarchySetup, saveCellRevision } from '../hierarchyEdit';
import type { CellDraft, EditRoot, InstanceRef } from '../hierarchyEdit';
import { circuitConnections } from '../schematic';
import { SubcircuitLibrary } from './SubcircuitLibrary';
import { DeviceSymbol as Symbol, MosAnnotation } from './SchematicDeviceSymbol';
import { MosOperatingPointWindow } from './MosOperatingPointWindow';
import { mosDimensions, formatMosValue } from '../schematicMos';
import { wireRoute, routePath, orthogonalRoute, pinPositions, stretchSegment, moveCorner, labelAnchor, nearestOnRoute, branchWire } from '../schematicGeometry';
import { namedSchematicNets, netGuideLinks } from '../schematicNetHighlight';
import { advancedSchematicExample, extraExamples, extraExampleNames, measureScIntegrator, scIntegratorWorkbenchSetup } from '../schematicExamples';
import type { ExtraExampleName } from '../schematicExamples';
import { measureSramArray, sramArrayWorkbenchSetup, weakWriteCell, weakWriteWidth } from '../sramArrayWorkbench';
import { useSessionState, useStoredSessionState, useValidatedSessionDraft } from '../useSessionState';
import { postSimulation, SimulationRequestError } from '../simulationRequest';
import { download } from '../storage';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { SpiceLog } from './SpiceLog';
import { WireDragPreview } from './WireDragPreview';
import { checkDcPaths } from '../schematicDcPaths';
import { SchematicNavigator } from './SchematicNavigator';
import { SchematicSelectionInfo } from './SchematicSelectionInfo';
import { WorkbenchSimulation } from './WorkbenchSimulation';
import { newProjectCell, WorkbenchProject } from './WorkbenchProject';
import { InstanceVersion } from './InstanceVersion';
import { useWorkbenchProject } from '../useWorkbenchProject';
import { maxProjectCells, validateWorkbenchCell } from '../workbenchProject';
import type { WorkbenchProject as Project } from '../workbenchProject';
import { WorkbenchWaveforms } from './WorkbenchWaveforms';
import { WorkbenchSramReadout } from './WorkbenchSramReadout';
import { defaultExperiment, schematicDesignKey, resultMatchesCircuit, validateExperiment, withExperimentOutputs } from '../workbenchExperiment';
import type { ExperimentSetup, WorkbenchRun,OutputSpec } from '../workbenchExperiment';
import { defaultOutput } from '../workbenchWaveforms';
import { boxSelection, copySelection, deleteSelection, selectionBounds, transformSelection } from '../workbenchEditing';
import { defaultWorkspaceLayout, validateWorkspaceLayout } from '../workbenchLayout';
import { useWorkbenchHistory } from '../useWorkbenchHistory';
import { useSpiceConnection } from '../useSpiceConnection';
import { runTestbench } from '../workbenchHistoryModel';
import type { SimulationProvenance } from '../simulationProvenance';
import '../schematic.css';
import '../workbench-workspace.css';
import '../instrument.css';

type Tool = 'select' | 'wire' | 'place' | 'pan' | 'label' | 'probe' | 'differential';
const ResultBatchBrowser=lazy(()=>import('./ResultBatchBrowser').then(m=>({default:m.ResultBatchBrowser})));
type Selection = { kind: 'device'; id: string; pin?: string } | { kind: 'wire' | 'label'; id: string } | null;
function sramAssistEnabled(dc: string) {
 try { return parseEngineering(dc) > .9; } catch { return false; }
}
const zoomDragThreshold = 5;

const snap = (n: number) => Math.round(n / 20) * 20;
const colors = ['#67d8cd', '#e8b66f', '#84adff', '#ec95bd'];
const prefixes: Record<DeviceKind, string> = { R: 'R', C: 'C', L: 'L', NMOS: 'MN', PMOS: 'MP', V: 'V', I: 'I', GND: 'G', J: 'J', S: 'S', X: 'X' };
const valueLabels: Record<string, string> = { value: '数值（R: Ω / C: F / L: H）', w: '单指宽度 W（m）', l: '沟道长度 L（m）', nf: 'finger 数 nf（1–1024）', m: 'multiple 数 m（1–1024）', dc: 'DC 偏置（V / A）', ac: 'AC 小信号幅度（V / A）', ron: '导通电阻 Ron（Ω）', roff: '关断电阻 Roff（Ω）', vt: '控制阈值 Vt（V）', vh: '迟滞半宽 Vh（V）', phase: 'AC 相位（°）', low: '脉冲低电平（V / A）', high: '脉冲高电平（V / A）', delay: '延迟（s）', rise: '上升时间（s）', fall: '下降时间（s）', width: '脉宽（s）', period: '周期（s）', amplitude: '正弦幅度（V / A）', frequency: '正弦频率（Hz）' };

type LegacyStamp = {graph:string|null; setup:string|null};
const graphKey='signal-lab:schematic-v1', setupKey='signal-lab:schematic-experiment-v1';
function legacyEditStamp(graph:Schematic,setup:ExperimentSetup):LegacyStamp {
 const stamp={graph:localStorage.getItem(graphKey),setup:localStorage.getItem(setupKey)};
 function matches<T>(raw:string|null,current:T,validate:(v:unknown)=>T){
  if(raw===null||raw===JSON.stringify(current))return true;
  return JSON.stringify(validate(JSON.parse(raw)))===JSON.stringify(validate(current));
 }
 if(!matches(stamp.graph,graph,validateSchematic)||!matches(stamp.setup,setup,validateExperiment))
  throw Error('父图或测试配置已在其他页面变更，请重新读取后再进入实例。');
 return stamp;
}
type EditFrame = {
 layout:typeof defaultWorkspaceLayout; stamp?:LegacyStamp;
 instance:Device; source:SubcircuitDefinition; parent:Schematic; original:CellDraft; draft:CellDraft;
 past:CellDraft[]; future:CellDraft[]; view:View; scrollY:number; scrollX:number; drawingScroll:number;
};
type EditChange = {id:string; before:Schematic; after:Schematic};
type HistoryEntry = Schematic | {changes:EditChange[]};

const workspaceViews=[
 {id:'editor',label:'原理图',icon:CircuitBoard},
 {id:'simulation',label:'仿真设置',icon:SlidersHorizontal},
 {id:'plot',label:'Plot 波形',icon:Activity},
 {id:'calculator',label:'计算器',icon:Calculator},
 {id:'raw',label:'结果与日志',icon:TerminalSquare},
] as const;
type WorkspaceView=typeof workspaceViews[number]['id'];

export default function SchematicWorkbench({courseLink}:{courseLink:string}) {
 const [mosPath,setMosPath]=useState<string|null>(null),[contextMenu,setContextMenu]=useState<{x:number;y:number}|null>(null);
 const menu=useRef<HTMLDivElement>(null);useEffect(()=>{if(contextMenu)menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();},[contextMenu]);
 const [frames,setFrames]=useState<EditFrame[]>([]);
 const frame=frames.at(-1);
 const [rootLayout,setRootLayout]=useStoredSessionState('@workbench-layout','workbench-layout-v1',defaultWorkspaceLayout,validateWorkspaceLayout),[liveRatio,setLiveRatio]=useState<number|null>(null);
 const layout=frame?.layout??rootLayout;
 const setLayout:typeof setRootLayout=change=>{
  if(!frame){setRootLayout(change);return;}
  setFrames(items=>{const last=items.at(-1)!;return [...items.slice(0,-1),{...last,layout:typeof change==='function'?change(last.layout):change}];});
 };
 const [narrow,setNarrow]=useState(()=>matchMedia('(max-width: 700px)').matches);
 const [drawer,setDrawer]=useState<'library'|'properties'|null>(null);
 const [showFiles,setShowFiles]=useState(false),[showLayout,setShowLayout]=useState(false),[showResources,setShowResources]=useState(false);
 const [pane,setPane]=useState<WorkspaceView>('editor');
 const resultWindow=useResultBrowserWindow();
 const [resultSettings,setResultSettings]=useStoredSessionState('@workbench-results',resultBrowserSettingsKey,defaultResultBrowserSettings,validateResultBrowserSettings);
 const [resultView,setResultView]=useState<ResultView>('plot'),[followLatest,setFollowLatest]=useState(true),[pinnedRun,setPinnedRun]=useState<WorkbenchRun|null>(null),[pinnedResult,setPinnedResult]=useState<CircuitResult|null>(null);
 const [batchesVisited,setBatchesVisited]=useState(false);
 const [browserFocus,setBrowserFocus]=useState<{at:string;id:string}>();
 const [browserLocation,setBrowserLocation]=useState<{at:string;id:string;outputId?:string;calculationId?:string;window?:ResolvedTimingWindow;marker?:number;output?:OutputSpec;definition?:CalcDefinition;measurement?:{label:string;value:number|null;unit:string;status:string;lower?:string;upper?:string}}>();
 const [temporaryOutputs,setTemporaryOutputs]=useState<{at:string;items:OutputSpec[]}|null>(null);
 const [calculatorDraft,setCalculatorDraft]=useState<{id:string;formula:string;name:string;resultAt:string;analysis:'ac'|'dc'|'tran'}>();
 const [visited,setVisited]=useState<Partial<Record<WorkspaceView,boolean>>>({});
 const [docksEngaged,setDocksEngaged]=useState(false);
 const [probePlotOpen,setProbePlotOpen]=useState(false),[outputEditorUsed,setOutputEditorUsed]=useState(false);
 const [stackRequested,setStackRequested]=useState(false);
 const plotMode=layout.mode==='stack'&&!stackRequested?'waveforms':layout.mode==='schematic'?'waveforms':layout.mode;
 const displayMode=!frame&&pane==='calculator'?'waveforms':!frame&&pane==='plot'?plotMode:'schematic';
 const drawingVisible=!!frame||pane==='editor'||pane==='plot'&&displayMode!=='waveforms';
 function openPane(next:WorkspaceView){
  setDrawer(null);setShowFiles(false);setShowLayout(false);
  if(next==='plot'||next==='calculator'){
   setResultView(next);setVisited(v=>({...v,[next]:true}));
   resultWindow.open(resultSettings.placement==='inline');
   if(resultSettings.placement==='inline'||resultWindow.mode==='embedded')setPane(next);
   return;
  }
  if(next!==pane)requestAnimationFrame(()=>document.querySelector('.sch-app')?.scrollIntoView({block:'start',behavior:'instant'}));
  setPane(next);setVisited(v=>v[next]?v:{...v,[next]:true});
 }
 function showResultView(next:ResultView){setResultView(next);if(next==='batches')setBatchesVisited(true);if(next==='calculator')setVisited(v=>({...v,calculator:true}));if(resultWindow.mode==='embedded')setPane(next==='calculator'?'calculator':'plot');}
 function prepareResults(next:ResultView='plot'){
  if(!resultSettings.autoOpen)return;
  setFollowLatest(true);setPinnedRun(null);setTemporaryOutputs(null);showResultView(next);
  setVisited(v=>({...v,plot:true}));resultWindow.open(resultSettings.placement==='inline');
 }
 useEffect(()=>{if(resultWindow.mode==='embedded')setPane(resultView==='calculator'?'calculator':'plot');else if(resultWindow.mode==='popup'||resultWindow.mode==='closed')setPane(v=>v==='plot'||v==='calculator'?'editor':v);},[resultWindow.mode]);
 const drawerTrigger=useRef<HTMLButtonElement|null>(null);
 const connection=useSpiceConnection();
 useEffect(()=>{
  const media=matchMedia('(max-width: 700px)');
  const change=()=>{setNarrow(media.matches);setDrawer(null);};
  media.addEventListener('change',change);
  return()=>media.removeEventListener('change',change);
 },[]);
 useEffect(()=>{if(narrow&&drawer)document.getElementById('workbench-'+drawer)?.focus({preventScroll:true});},[narrow,drawer]);
 function closeDrawer(){setDrawer(null);drawerTrigger.current?.focus({preventScroll:true});}
 const libraryVisible=layout.library,propertiesVisible=layout.properties,focused=layout.focused;
 const showLibrary=narrow?drawer==='library':(!!frame||docksEngaged)&&!focused&&libraryVisible;
 const showProperties=narrow?drawer==='properties':(!!frame||docksEngaged)&&!focused&&propertiesVisible;
 function toggleDock(which:'library'|'properties',button:HTMLButtonElement){
  if(narrow){drawerTrigger.current=button;setDrawer(v=>v===which?null:which);return;}
  const show=which==='library'?showLibrary:showProperties;
  setDocksEngaged(true);
  setLayout(v=>({...v,focused:false,library:which==='library'?!show:showLibrary,properties:which==='properties'?!show:showProperties}));
 }
 const setFocused=(fn:boolean|((v:boolean)=>boolean))=>setLayout(v=>({...v,focused:typeof fn==='function'?fn(v.focused):fn}));
 const workspace=useRef<HTMLDivElement>(null),resizing=useRef(false);
 const savedHistory=useWorkbenchHistory(),runs=savedHistory.history.runs,referenceRun=runs.find(r=>r.id===savedHistory.history.referenceId)||null;
 const setReferenceRun=(run:WorkbenchRun|null)=>savedHistory.compare(run?.id||null);
 const legacyDraft = useValidatedSessionDraft('@schematic-graph', graphKey, schematicExample('rc'), validateSchematic);
 const {value:legacyGraph,save:setLegacyGraph}=legacyDraft;
 const [legacySetup,setLegacySetup]=useStoredSessionState('@schematic-experiment','schematic-experiment-v1',defaultExperiment(legacyGraph),validateExperiment);
 const work=useWorkbenchProject(), [showProject,setShowProject]=useState(false);
 const dirtyLayers=useMemo(()=>frames.map(f=>f.original!==f.draft&&JSON.stringify(f.draft)!==JSON.stringify(f.original)),[frames]);
 const draftDirty=dirtyLayers.at(-1)??false;
 const rootGraph=work.working?.graph ?? legacyGraph, graph=frame?.draft.graph??rootGraph, testSetup=work.working?.setup ?? legacySetup;
 const inspectTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>clearTimeout(inspectTimer.current),[graph]);
 const legacyDirty=!work.project&&legacyGraph!==legacyDraft.saved;
 const unsaved=dirtyLayers.includes(true)||legacyDirty||work.dirty;
 useEffect(()=>{
  if(!unsaved)return;
  const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
  const leave=(event:Event)=>{
   const message=dirtyLayers.includes(true)?'离开将放弃未保存的子电路修改。':work.dirty?'工程编辑尚未保存，请先修正或导出草稿。':'原理图草稿尚未保存。';
   if(!window.confirm(message+' 确定离开工作台吗？'))event.preventDefault();
  };
  window.addEventListener('beforeunload',warn);
  window.addEventListener('signal-lab:leave-workspace',leave);
  return()=>{window.removeEventListener('beforeunload',warn);window.removeEventListener('signal-lab:leave-workspace',leave);};
 },[unsaved,dirtyLayers,work.dirty]);
 const setGraph=work.project?work.setGraph:setLegacyGraph, setTestSetup=work.project?work.setSetup:setLegacySetup;
 const configurationMismatch=testSetup.designKey!==schematicDesignKey(rootGraph);

 const initialCells=useMemo(()=>advancedSchematicExample('sc-integrator').definitions||[],[]);
 const [legacyLibrary,setLegacyLibrary]=useStoredSessionState('@subcircuit-library','subcircuit-library-v1',initialCells,validateSubcircuitDefinitions);
 const library=work.project?.library ?? legacyLibrary;
 const [selectionDraft,setSelectionIds]=useState<string[]>([]),[libraryMode,setLibraryMode]=useState<'manage'|'pack'|null>(null),[inspectCell,setInspectCell]=useState<string|null>(null);
 const selectionIds=useMemo(()=>selectionDraft.filter(id=>graph.devices.some(d=>d.id===id)),[selectionDraft,graph.devices]);
 const [rootPast, setPast] = useSessionState<HistoryEntry[]>('@schematic-undo', []), [rootFuture, setFuture] = useSessionState<HistoryEntry[]>('@schematic-redo', []);
 const past=frame?.past??rootPast, future=frame?.future??rootFuture;
 const [rootResult, setResult] = useSessionState<CircuitResult | null>('@schematic-result', null), [busy, setBusy] = useSessionState('@schematic-busy', false);
 const result=frame?null:rootResult;
 const [failure, setFailure] = useSessionState('@schematic-error', ''), [log, setLog] = useSessionState<string | null>('@schematic-log', null);
 const [failedRun,setFailedRun]=useSessionState<WorkbenchRun|null>('@schematic-failed-attempt',null);
 const [attemptAt, setAttemptAt] = useSessionState('@schematic-at', '');
 const [attemptProvenance,setAttemptProvenance]=useSessionState<SimulationProvenance|undefined>('@schematic-provenance',undefined);
 const [selection, setSelected] = useState<Selection>(null), [tool, setTool] = useState<Tool>('select'), [placing, setPlacing] = useState<{ kind: DeviceKind; preset?: string; cell?: string }>({ kind: 'R' });
 const selected=selection&&(selection.kind==='device'?graph.devices.some(d=>d.id===selection.id):selection.kind==='wire'?graph.wires.some(w=>w.id===selection.id):graph.labels?.some(l=>l.id===selection.id))?selection:null;
 const [startPin, setStartPin] = useState<Terminal | null>(null), [pointer, setPointer] = useState({ x: 0, y: 0 }), [moving, setMoving] = useState<Device | null>(null);
 const [draftPoints, setDraftPoints] = useState<Position[]>([]), [verticalFirst, setVerticalFirst] = useState(false), [labelName, setLabelName] = useState('OUT');
 const [groupPreview,setGroupPreview]=useState<Schematic|null>(null),[marquee,setMarquee]=useState<{a:Position;b:Position}|null>(null);
 const [zoomBox, setZoomBox] = useState<{ a: Position; b: Position } | null>(null);
 const [editedWire, setEditedWire] = useState<Wire | null>(null), [editedLabel, setEditedLabel] = useState<NetLabel | null>(null);
 const [showCheckPins,setShowCheckPins]=useState(false);
 const [specSnapshotId,setSpecSnapshotId]=useState<string|null>(null);
 const specSnapshot=runs.find(run=>run.id===specSnapshotId&&run.result?.at===result?.at);
 const [hoveredNet, setHoveredNet] = useState<string | null>(null);
 const [lockedAnchor, setLockedAnchor] = useState<string | null>(null);
 const [view, setView] = useState<View>(()=>fittedView(graph)), [message, setMessage] = useState(''), [probe, setProbe] = useState(''), [showOp, setShowOp] = useState(false);
 const [firstProbe,setFirstProbe]=useState<{graph:Schematic;node:string}|null>(null);
 const [pairedProbe,setPairedProbe]=useState<{graph:Schematic;positive:string;negative:string}|null>(null);
 const pendingProbe=tool==='differential'&&firstProbe?.graph===graph?firstProbe.node:null;
 const activePair=pairedProbe?.graph===graph?pairedProbe:null;
 useEffect(()=>{if(tool!=='differential')setFirstProbe(null);},[tool]);
 const svg = useRef<SVGSVGElement>(null), fileInput = useRef<HTMLInputElement>(null);
 const netClick = useRef<{ anchor: string; pointerId: number; x: number; y: number } | null>(null);
 const drag = useRef<{ type: 'device' | 'pan' | 'corner' | 'segment' | 'label' | 'box' | 'group'; ids?:string[]; moved?:boolean; finalGraph?:Schematic; extend?:boolean; id?: string; startX: number; startY: number; x: number; y: number; initialView: View; finalDevice?: Device; route?: Position[]; index?: number; wire?: Wire; finalWire?: Wire; label?: NetLabel; finalLabel?: NetLabel } | null>(null);
 const rightDrag = useRef<{ id: number; x: number; y: number; start: Position; deviceId?: string; moved: boolean; cancelled: boolean } | null>(null);
 useEffect(() => {
  const canvas = svg.current!;
  function wheelZoom(event: WheelEvent) {
   if (event.ctrlKey || event.metaKey || !event.deltaY) return;
   event.preventDefault();
   if (drag.current || rightDrag.current) return;
   const transform = canvas.getScreenCTM();
   if (!transform) return;
   const cursor = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
   const box = canvas.viewBox.baseVal;
   const anchor = { x: (cursor.x - box.x) / box.width, y: (cursor.y - box.y) / box.height };
   const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
   const factor = Math.exp(Math.max(-.6, Math.min(.6, pixels * .002)));
   setView(previous => zoomView(previous, factor, anchor));
  }
  canvas.addEventListener('wheel', wheelZoom, { passive: false });
  return () => canvas.removeEventListener('wheel', wheelZoom);
 }, []);
 const rendering = groupPreview||{ ...graph, devices: moving ? graph.devices.map(d => d.id === moving.id ? moving : d) : graph.devices, wires: editedWire ? graph.wires.map(w => w.id === editedWire.id ? editedWire : w) : graph.wires, labels: editedLabel ? (graph.labels || []).map(l => l.id === editedLabel.id ? editedLabel : l) : graph.labels || [] };
 const compiled = useMemo(() => { try {
  if(frame){
   const valid=validateSchematic(graph), attached=new Set(valid.devices.flatMap(d=>localPins(d).map(p=>pinKey({device:d.id,pin:p.pin}))));
   const ports=frame.draft.ports.filter(p=>attached.has(pinKey(p.anchor)));
   const c=circuitConnections(valid,ports.map(p=>p.anchor));
   return {...c,errors:[...c.errors,...frame.draft.ports.filter(p=>!ports.includes(p)).map(p=>'端口 '+p.name+' 缺少内部引脚 '+pinKey(p.anchor))],mosDevices:[],netlist:''};
  }
  return compileSchematic(graph);
 } catch (e) { return { errors: [e instanceof Error ? e.message : '电路参数无效'], warnings: [], markers: [], pinNodes: {} as Record<string, string>, nodes: [] as string[], mosDevices:[], netlist: '' }; } }, [graph,frame]);
 const dcFindings=useMemo(()=>checkDcPaths(graph,compiled.pinNodes,frame?.draft.ports.map(p=>p.anchor)),[graph,compiled.pinNodes,frame]);
 const markedPins=useMemo(()=>{
  const marked=new Map<string,string>();
  if(showCheckPins){
   for(const issue of dcFindings)if(issue.kind!=='conditional')for(const anchor of issue.anchors)marked.set(pinKey(anchor),issue.kind);
   for(const issue of compiled.markers)for(const anchor of issue.anchors)marked.set(pinKey(anchor),issue.kind??'connectivity');
  }
  return marked;
 },[compiled,dcFindings,showCheckPins]);
 const resultCircuit = useMemo(() => result ? compileSchematic(result.snapshot) : null, [result]);
 // Placement, object-key ordering and title changes do not change the simulated circuit.
 const viewedRun=runs.find(run=>run.result&&run.result.at===result?.at&&run.result.netlist===result.netlist);
 const stale = useMemo(()=>!!result && !resultMatchesCircuit(graph,result),[graph,result]);
 const calculatorSnapshot=specSnapshot??(stale||configurationMismatch?viewedRun:undefined);
 const selectedBrowserRun=!followLatest&&pinnedRun?(runs.find(r=>r.id===pinnedRun.id)??pinnedRun):null;
 const browserResult=selectedBrowserRun?(selectedBrowserRun.result??pinnedResult):result;
 const browserStale=useMemo(()=>browserResult===result?stale:!!browserResult&&!resultMatchesCircuit(graph,browserResult),[browserResult,result,stale,graph]);
 const retainedRun=browserResult?runs.find(r=>r.result?.at===browserResult.at&&r.result.netlist===browserResult.netlist):undefined;
 const browserSnapshot=selectedBrowserRun?.result?selectedBrowserRun:selectedBrowserRun?retainedRun:calculatorSnapshot??(failure?viewedRun:undefined);
 const browserFrozen=!!browserSnapshot;
 const location=browserLocation?.at===browserResult?.at?browserLocation:undefined;
 const browserOutputs=useMemo(()=>temporaryOutputs&&temporaryOutputs.at===browserResult?.at?temporaryOutputs.items:
  browserSnapshot?(browserSnapshot.setup?.outputs??(location?.output?[location.output]:[])):
  configurationMismatch?[]:testSetup.outputs,[temporaryOutputs,browserResult?.at,browserSnapshot,location?.output,configurationMismatch,testSetup.outputs]);
 const sourceCalculations=browserSnapshot?(browserSnapshot.calculatorNotes?.definitions??browserSnapshot.setup?.calculations??[]):configurationMismatch?[]:testSetup.calculations??[];
 const browserCalculations=useMemo(()=>location?.definition&&!sourceCalculations.some(d=>d.id===location.definition!.id)?[...sourceCalculations,location.definition]:sourceCalculations,[sourceCalculations,location?.definition]);
 const browserFailure=selectedBrowserRun?(selectedBrowserRun.state==='failed'?selectedBrowserRun.error||'求解失败':''):failure;
 const diagnosticRun=browserFailure?(selectedBrowserRun??failedRun):null;
 function inspectBrowserRun(run:WorkbenchRun){setPinnedResult(run.result??browserResult);setPinnedRun(run);setFollowLatest(false);setTemporaryOutputs(null);inspectRun(run,false,true);showResultView(run.result?'plot':'logs');}
 function setBrowserOutputs(items:OutputSpec[]){if(browserFrozen||browserStale||configurationMismatch){if(browserResult)setTemporaryOutputs({at:browserResult.at,items});}else{setTemporaryOutputs(null);setTestSetup(v=>withExperimentOutputs(v,items));}}
 function addBrowserSignal(kind:'voltage'|'current'|'mos',node:string){
  if(!browserResult)return;
  const existing=browserOutputs.find(o=>o.kind===kind&&o.positive===node&&(kind!=='voltage'||!o.negative||o.negative==='0'));
  if(existing){setBrowserOutputs(browserOutputs.map(o=>o.id===existing.id?{...o,enabled:true}:o));setBrowserFocus({at:browserResult.at,id:existing.id});}
  else if(browserOutputs.length<12){const output={...defaultOutput(node,crypto.randomUUID()),kind,reference:kind==='mos'?'gm':'',display:kind==='mos'?'real':'mag'} as OutputSpec;output.label=kind==='voltage'?'V('+node+')':kind==='current'?'I('+node+')':node+' · gm';setBrowserOutputs([...browserOutputs,output]);setBrowserFocus({at:browserResult.at,id:output.id});}
  else setMessage('观察列表最多 12 项，请先移除不需要的信号。');
  showResultView('plot');
 }
 const selectedDevice = selected?.kind === 'device' ? graph.devices.find(d => d.id === selected.id) : undefined;
 const selectedDefinition = selectedDevice?.cell ? graph.definitions?.find(d=>d.id===selectedDevice.cell) : undefined;
 const selectedMosDimensions=selectedDevice&&['NMOS','PMOS'].includes(selectedDevice.kind)?mosDimensions(selectedDevice):null;
 const selectedWire = selected?.kind === 'wire' ? graph.wires.find(w => w.id === selected.id) : undefined;
 const selectedLabel = selected?.kind === 'label' ? (graph.labels || []).find(l => l.id === selected.id) : undefined;
 const selectedPin = selected?.kind === 'device' ? selected.pin : undefined;
 const selectedTerminal = selectedWire?.a ?? selectedLabel?.anchor ?? (selectedDevice
  ? {device: selectedDevice.id, pin: selectedPin ?? localPins(selectedDevice)[0]?.pin}
  : undefined);
 const selectedNet=selectedTerminal?compiled.pinNodes[pinKey(selectedTerminal)]:undefined;
 function operatingPointFor(id: string) {
  return result?.mosOperatingPoints.find(point => point.path === id || point.path.startsWith(id + '/'));
 }
 const selectedOperatingPoint = !stale && selectedDevice ? operatingPointFor(selectedDevice.id) : undefined;
 function openSelectionProperties(){setDocksEngaged(true);setLayout(v=>({...v,focused:false,properties:true}));if(narrow)setDrawer('properties');}
 function addSelectedWave(){
  if(!selectedTerminal || !selectedNet || !addVoltageOutput(selectedNet))return;
  setFirstProbe(null);setProbe(pinKey(selectedTerminal));openPane('plot');
 }
 function selectPositive(){if(!selectedNet)return;setFirstProbe({graph,node:selectedNet});setTool('differential');setMessage('正端 '+selectedNet+' 已选，请点击另一网络作为负端。');}
 function calculateSelection(){
  if(!selectedNet || !result || result.noise || result.analysis.kind==='op')return;
  setCalculatorDraft({id:crypto.randomUUID(),formula:'V('+selectedNet+')',name:'网络 '+selectedNet,resultAt:result.at,analysis:result.analysis.kind});
  openPane('calculator');
 }

 const originalPositions=useMemo(()=>pinPositions(graph.devices),[graph.devices]);
 const positions = rendering.devices===graph.devices ? originalPositions : pinPositions(rendering.devices);
 const previewing=!!(moving||groupPreview||editedWire);
 const namedNets = useMemo(() => graph.labels?.length ? namedSchematicNets(graph) : null, [graph]);
 const lockedNode = lockedAnchor ? namedNets?.pinNodes[lockedAnchor] : undefined;
 const lockedNet = lockedNode && namedNets?.labelsByNet.has(lockedNode) ? lockedNode : null;
 const highlightedNet = lockedNet ?? hoveredNet;
 const highlightedLabels = highlightedNet ? namedNets?.labelsByNet.get(highlightedNet) : undefined;
 const highlightedLabelIds = new Set(highlightedLabels?.map(label => label.id));
 const guideLinks = highlightedLabels && namedNets ? netGuideLinks(highlightedLabels.map(label => ({
  group: namedNets.wiredGroups.get(pinKey(label.anchor))!,
  point: labelAnchor(label, rendering, positions),
 }))) : [];
 function namedWireNet(wire: Wire) {
  const net = namedNets?.pinNodes[pinKey(wire.a)];
  return net && namedNets?.labelsByNet.has(net) ? net : undefined;
 }
 const exampleInfo = Object.values(extraExamples).find(e => e.title === graph.title);
 const currentNet = probe ? compiled.pinNodes[probe] : undefined;
 const resultNet = probe ? resultCircuit?.pinNodes[probe] : undefined;
 function editDraft(draft:CellDraft) {
  setFrames(items=>{const last=items.at(-1)!;return [...items.slice(0,-1),{...last,draft,past:[...last.past.slice(-59),last.draft],future:[]}];});
  setMessage('');
 }
 function commit(next:Schematic) {
  if(JSON.stringify(next)===JSON.stringify(graph))return;
  if(frame){editDraft({...frame.draft,graph:next});return;}
  setPast(v=>[...v.slice(-59),graph]);setFuture([]);setGraph(next);setMessage('');
 }
 const rootId=work.project?.active??'current';
 function editRoots():EditRoot[] {
  if(frames.length>1)return [{id:rootId,graph:frames.at(-2)!.draft.graph}];
  return work.project?work.project.cells.map(c=>({id:c.id,graph:c.id===rootId?rootGraph:c.graph})):[{id:rootId,graph:rootGraph}];
 }
 function writeHierarchy(changes:EditChange[],reverse=false){
  const expected=(c:EditChange)=>reverse?c.after:c.before;
  const target=(c:EditChange)=>reverse?c.before:c.after;
  if(work.project){
   const project=work.exportSnapshot(), seen=new Set<string>();
   const cells=project.cells.map(cell=>{
    const change=changes.find(c=>c.id===cell.id);
    if(!change)return cell;
    if(JSON.stringify(cell.graph)!==JSON.stringify(expected(change)))throw Error(cell.graph.title+' 已变更，请先核对工程。');
    seen.add(cell.id);
    const next=target(change), rebind=(s:ExperimentSetup)=>rebindHierarchySetup(s,cell.graph,next);
    return validateWorkbenchCell({...cell,graph:next,setup:rebind(cell.setup),...(cell.tests?{tests:cell.tests.map(rebind)}:{})});
   });
   if(seen.size!==changes.length)throw Error('待更新的工程电路已经移除。');
   work.save({...project,cells});
  }else{
   if(legacyDraft.unreadable||legacyDirty)throw Error('请先保存父图或恢复已保存版本。');
   const change=changes[0];
   const next=target(change),setup=rebindHierarchySetup(testSetup,rootGraph,next);
   const storedGraph=localStorage.getItem(graphKey),storedSetup=localStorage.getItem(setupKey),stamp=frames[0]?.stamp;
   if(stamp&&(storedGraph!==stamp.graph||storedSetup!==stamp.setup))throw Error('父图或测试配置已在另一个页面更新。本次没有写入，请核对最新父图。');
   if(!stamp&&storedGraph&&JSON.stringify(validateSchematic(JSON.parse(storedGraph)))!==JSON.stringify(validateSchematic(expected(change))))
    throw Error('父图已变更，无法重放这次层次编辑。');
   try{
    localStorage.setItem(graphKey,JSON.stringify(next));
    localStorage.setItem(setupKey,JSON.stringify(setup));
   }catch{
    if(localStorage.getItem(graphKey)!==storedGraph){if(storedGraph===null)localStorage.removeItem(graphKey);else localStorage.setItem(graphKey,storedGraph);}
    throw Error('无法保存层次修改，请检查浏览器可用空间。');
   }
   setLegacySetup(setup);setLegacyGraph(next);
  }
 }
 function travelHistory(reverse:boolean){
  if(frame){
   const draft=reverse?frame.past.at(-1):frame.future[0];
   if(!draft)return;
   setFrames(items=>[...items.slice(0,-1),{...frame,draft,
    past:reverse?frame.past.slice(0,-1):[...frame.past,frame.draft],
    future:reverse?[frame.draft,...frame.future]:frame.future.slice(1)}]);
  }else{
   const entry=reverse?rootPast.at(-1):rootFuture[0];
   if(!entry)return;
   const opposite='changes' in entry?entry:graph;
   try{if('changes' in entry)writeHierarchy(entry.changes,reverse);else setGraph(entry);}
   catch(error){setMessage((error as Error).message);return;}
   setPast(v=>reverse?v.slice(0,-1):[...v.slice(-59),opposite]);
   setFuture(v=>reverse?[opposite,...v]:v.slice(1));
  }
  cancel();
 }
 function undo(){travelHistory(true);}
 function redo(){travelHistory(false);}
 function enterInstance(instance:Device){
  clearTimeout(inspectTimer.current);
  if(busy){setMessage('请在本次仿真结束后进入实例。');return;}
  const source=graph.definitions?.find(d=>d.id===instance.cell);
  if(!source)return;
  try{
   const original=openCellDraft(source,graph.definitions??[]);
   const saved:EditFrame={instance,source,parent:graph,original,draft:original,past:[],future:[],view,
    layout:{...layout,mode:'schematic',focused:false,properties:true},
    ...(!frame&&!work.project?{stamp:legacyEditStamp(rootGraph,testSetup)}:{}),
    scrollY:window.scrollY,scrollX:window.scrollX,drawingScroll:svg.current?.closest('.wb-drawing')?.scrollTop??0};
   setFrames(items=>[...items,saved]);cancel();clearNetHighlight();setSelected(null);setSelectionIds([]);
   setProbe('');setMosPath(null);setContextMenu(null);setMessage('');setDrawer(null);setView(fittedView(original.graph));
   requestAnimationFrame(()=>document.querySelector('.wb-hierarchy-bar')?.scrollIntoView({block:'nearest'}));
  }catch(error){setMessage((error as Error).message);}
 }
 function leaveInstance(parentDraft?:CellDraft){
  if(!frame)return;
  setFrames(items=>{
   const parents=items.slice(0,-1), parent=parents.at(-1);
   if(parent&&parentDraft)parents[parents.length-1]={...parent,draft:parentDraft,past:[...parent.past.slice(-59),parent.draft],future:[]};
   return parents;
  });
  cancel();clearNetHighlight();setProbe('');setMessage('');setDrawer(null);
  setSelectionIds([frame.instance.id]);setSelected({kind:'device',id:frame.instance.id});setView(frame.view);
  requestAnimationFrame(()=>{const region=svg.current?.closest('.wb-drawing');if(region)region.scrollTop=frame.drawingScroll;
   window.scrollTo({left:frame.scrollX,top:frame.scrollY,behavior:'instant'});svg.current?.focus({preventScroll:true});});
 }
 function saveInstance(selected:InstanceRef[]){
  if(!frame)return;
  const roots=editRoots();
  const updated=saveCellRevision(roots,frame.source,frame.parent.definitions??[],frame.draft,selected,
   [...library,...frames.flatMap(f=>f.parent.definitions??[])]);
  const next=updated.get(rootId);
  if(!next)throw Error('当前实例必须包含在更新范围内。');
  if(frames.length>1){leaveInstance({...frames.at(-2)!.draft,graph:next});return;}
  const changes=roots.flatMap(r=>updated.has(r.id)?[{id:r.id,before:r.graph,after:updated.get(r.id)!}]:[]);
  writeHierarchy(changes);setPast(v=>[...v.slice(-59),{changes}]);setFuture([]);leaveInstance();
  setMessage('已保存子电路新版本，更新 '+selected.length+' 个实例。');
 }
 function cancel() { setFirstProbe(null); setGroupPreview(null);setMarquee(null);setStartPin(null); setDraftPoints([]); setMoving(null); setEditedWire(null); setEditedLabel(null); setHoveredNet(null); netClick.current = null; drag.current = null; setTool('select'); }
 function trackNetClick(e: ReactPointerEvent, anchor: Terminal) {
  setPairedProbe(null);
  netClick.current = { anchor: pinKey(anchor), pointerId: e.pointerId, x: e.clientX, y: e.clientY };
 }
 function clearNetHighlight() {
  setPairedProbe(null);setFirstProbe(null);setLockedAnchor(null); setHoveredNet(null); netClick.current = null;
 }
 function point(e: { clientX: number; clientY: number }) { const p = new DOMPoint(e.clientX, e.clientY); return p.matrixTransform(svg.current!.getScreenCTM()!.inverse()); }
 function openCanvasMenu(x: number, y: number, deviceId?: string) {
  if (deviceId && !selectionIds.includes(deviceId)) {
   setSelectionIds([deviceId]); setSelected({ kind: 'device', id: deviceId });
  }
  setContextMenu({ x: Math.max(5, Math.min(innerWidth - 225, x)), y: Math.max(5, Math.min(innerHeight - 355, y)) });
 }
 function startRightDrag(e: ReactPointerEvent<SVGSVGElement>) {
  if (e.button !== 2) return;
  e.preventDefault(); e.stopPropagation();
  if (drag.current || rightDrag.current) return;
  const deviceId = (e.target as Element).closest<SVGGElement>('[data-device]')?.dataset.device;
  rightDrag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: point(e), deviceId, moved: false, cancelled: false };
  e.currentTarget.focus({ preventScroll: true });
  e.currentTarget.setPointerCapture(e.pointerId);
  setHoveredNet(null);
 }
 function addDevice(x: number, y: number) {
  if (graph.devices.length >= 80) { setMessage('首版最多 80 个器件'); return; }
  if(placing.kind==='X'){
   try{const all=[...graph.definitions||[],...library.filter(d=>!graph.definitions?.some(c=>c.id===d.id))],def=all.find(d=>d.id===placing.cell);if(!def)throw Error('未找到要放置的子电路');const next=placeLibraryCell(graph,def,all,snap(x),snap(y));commit(next.graph);setSelected({kind:'device',id:next.instance.id});setSelectionIds([next.instance.id]);setTool('select');}catch(e){setMessage(e instanceof Error?e.message:'放置子电路失败');}return;
  }
  const prefix = prefixes[placing.kind]; let i = 1; while (graph.devices.some(d => d.id === prefix + i)) i++;
  const d = newDevice(placing.kind, prefix + i, snap(x), snap(y));
  if (placing.preset === 'VAC') d.values.ac = '1';
  if (placing.preset === 'VPULSE') d.values.wave = 'PULSE';
  if (placing.preset === 'VSIN') d.values.wave = 'SIN';
  commit({ ...graph, devices: [...graph.devices, d] }); setSelected({ kind: 'device', id: d.id }); setSelectionIds([d.id]);setTool('select');
 }
 function chooseCell(def:SubcircuitDefinition){
  if(narrow)setDrawer(null);
  const old=graph.definitions?.find(d=>d.id===def.id);if(old&&JSON.stringify(old)!==JSON.stringify(def)){setMessage('该单元 ID 与当前电路快照冲突，请以新单元名/ID 导入后使用。');return;}
  setPlacing({kind:'X',cell:def.id});setTool('place');setStartPin(null);setDraftPoints([]);
 }
 function backgroundDown(e: ReactPointerEvent<SVGSVGElement>) {
  if (e.button !== 0 && e.button !== 1) return;
  const p = point(e); e.currentTarget.focus();
  if (tool === 'place' && e.button === 0) { addDevice(p.x, p.y); return; }
  if (tool === 'wire' && startPin && e.button === 0) { const previous = draftPoints.at(-1) || positions.get(pinKey(startPin))!; const leg = orthogonalRoute([previous, { x: snap(p.x), y: snap(p.y) }], verticalFirst).slice(1); if (draftPoints.length + leg.length > 60) return setMessage('每条线最多 64 个路径点，请完成当前连线。'); setDraftPoints([...draftPoints, ...leg]); return; }
  if (tool === 'pan' || e.button === 1) { e.preventDefault(); drag.current = { type: 'pan', startX: p.x, startY: p.y, x: e.clientX, y: e.clientY, initialView: view }; e.currentTarget.setPointerCapture(e.pointerId); }
  else if (tool === 'select') {setSelected(null);if(!e.shiftKey)setSelectionIds([]);setMarquee({a:p,b:p});drag.current={type:'box',startX:p.x,startY:p.y,x:p.x,y:p.y,initialView:view,ids:e.shiftKey?selectionIds:[],extend:e.shiftKey};e.currentTarget.setPointerCapture(e.pointerId);}
 }
 function deviceDown(e: ReactPointerEvent<SVGGElement>, d: Device) {
  clearTimeout(inspectTimer.current);
  if (tool === 'pan' || e.button !== 0) return;
  e.stopPropagation(); setSelected({ kind: 'device', id: d.id }); svg.current?.focus({preventScroll:true});
  if(e.shiftKey&&tool==='select'){const ids=selectionIds.includes(d.id)?selectionIds.filter(id=>id!==d.id):[...selectionIds,d.id];setSelectionIds(ids);setSelected(ids.length?{kind:'device',id:ids.at(-1)!}:null);return;}
  if(tool==='select'&&selectionIds.length>1&&selectionIds.includes(d.id)){const p=point(e);drag.current={type:'group',id:d.id,ids:selectionIds,startX:p.x,startY:p.y,x:d.x,y:d.y,initialView:view};return;}
  setSelectionIds([d.id]);
  if (tool !== 'select') return;
  const p = point(e); drag.current = { type: 'device', id: d.id, startX: p.x, startY: p.y, x: d.x, y: d.y, initialView: view };
 }
 function pointerMove(e: ReactPointerEvent<SVGSVGElement>) {
  const right = rightDrag.current;
  if (right?.id === e.pointerId) {
   right.moved ||= Math.hypot(e.clientX - right.x, e.clientY - right.y) >= zoomDragThreshold;
   if (right.moved && !right.cancelled) setZoomBox({ a: right.start, b: point(clampToCanvas(e.currentTarget, e.clientX, e.clientY)) });
   return;
  }
  const active = drag.current;
  const click = netClick.current;
  if (click?.pointerId === e.pointerId && Math.hypot(e.clientX - click.x, e.clientY - click.y) >= 4) netClick.current = null;
  const net = !active && e.pointerType !== 'touch' ? (e.target as Element).closest('[data-label-net]')?.getAttribute('data-label-net') ?? null : null;
  if (net !== hoveredNet) setHoveredNet(net);
  if (!active && !(startPin && tool === 'wire')) return;
  const p = point(e); if (startPin && tool === 'wire') setPointer({ x: p.x, y: p.y });
  if (!active) return;
  if (active.type === 'pan') {
   const bounds = e.currentTarget.getBoundingClientRect(), initial = active.initialView;
   const scale = Math.min(bounds.width / initial.w, bounds.height / initial.h);
   setView({ ...initial, x: initial.x - (e.clientX - active.x) / scale, y: initial.y - (e.clientY - active.y) / scale });
  }
  else if(active.type==='box'){setMarquee({a:{x:active.startX,y:active.startY},b:p});}
  else if(active.type==='device'||active.type==='group'){
   const dx=snap(p.x-active.startX),dy=snap(p.y-active.startY);
   if(dx===0&&dy===0){
    active.finalDevice=undefined;active.finalGraph=undefined;setMoving(null);setGroupPreview(null);return;
   }
   svg.current?.setPointerCapture(e.pointerId);active.moved=true;
   if(active.type==='group'){
    try{
     const next=transformSelection(graph,active.ids??[],'move',{x:dx,y:dy});
     active.finalGraph=next;setGroupPreview(next);
    }catch{/* Keep the last preview within the drawing limits. */}
   }else{
    const device=graph.devices.find(d=>d.id===active.id)!;
    const next={...device,x:Math.max(-9900,Math.min(9900,active.x+dx)),y:Math.max(-9900,Math.min(9900,active.y+dy))};
    active.finalDevice=next;setMoving(next);
   }
  }
  else if (active.type === 'label') {
   if (netClick.current) return;
   const next = { ...active.label!, dx: Math.max(-9900,Math.min(9900,snap(active.x + p.x - active.startX))), dy: Math.max(-9900,Math.min(9900,snap(active.y + p.y - active.startY))) };
   active.finalLabel = next; setEditedLabel(next);
  }
  else if (active.route && active.wire) {
   const delta = { x: snap(p.x - active.startX), y: snap(p.y - active.startY) };
   const old = active.route[active.index!];
   const route = active.type === 'segment' ? stretchSegment(active.route, active.index!, delta) : moveCorner(active.route,active.index!,{x:old.x+delta.x,y:old.y+delta.y});
   if (route.length > 66 || route.some(p => Math.abs(p.x) > 10000 || Math.abs(p.y) > 10000)) return;
   if(routePath(route)===routePath(active.route)){active.finalWire=undefined;setEditedWire(null);return;}
   netClick.current=null;svg.current?.setPointerCapture(e.pointerId);
   const next = { ...active.wire, points: route.slice(1, -1) }; active.finalWire = next; setEditedWire(next);
  }
 }
 function openMos(d:Device){
  if(d.kind==='NMOS'||d.kind==='PMOS')setMosPath(d.id);
  else if(d.kind==='X'){const child=operatingPointFor(d.id);if(child)setMosPath(child.path);}
 }
 function pointerUp(e: ReactPointerEvent<SVGSVGElement>) {
  const right = rightDrag.current;
  if (right?.id === e.pointerId && e.button === 2) {
   rightDrag.current = null;
   setZoomBox(null);
   if (right.cancelled) return;
   const end = clampToCanvas(e.currentTarget, e.clientX, e.clientY);
   const width = Math.abs(end.clientX - right.x), height = Math.abs(end.clientY - right.y);
   if (!right.moved && Math.hypot(width, height) < zoomDragThreshold) {
    openCanvasMenu(e.clientX, e.clientY, right.deviceId);
   } else if (width >= zoomDragThreshold && height >= zoomDragThreshold) {
    const cursor = point(end), canvas = e.currentTarget.getBoundingClientRect();
    // The screen dimensions account for SVG letterboxing in a narrow or split workspace.
    const factor = Math.max((width + 28) / canvas.width, (height + 28) / canvas.height);
    setView(previous => {
     const next = zoomView(previous, Math.min(1, factor));
     return { ...next, x: (right.start.x + cursor.x - next.w) / 2, y: (right.start.y + cursor.y - next.h) / 2 };
    });
   }
   return;
  }
  const click = netClick.current;
  if (click?.pointerId === e.pointerId) {
   netClick.current = null;
   const net = namedNets?.pinNodes[click.anchor];
   if (net && namedNets?.labelsByNet.has(net) && Math.hypot(e.clientX - click.x, e.clientY - click.y) < 4) setLockedAnchor(click.anchor);
  }
  const active = drag.current;
  if (active?.type === 'box' && marquee) {
   const ids = [...new Set([...(active.ids || []), ...boxSelection(graph, marquee.a, marquee.b)])];
   setSelectionIds(ids);
   setSelected(ids.length ? { kind: 'device', id: ids[0] } : null);
  }
  if (active?.finalGraph) commit(active.finalGraph);
  const d = active?.finalDevice, w = active?.finalWire, l = active?.finalLabel;
  if (d) commit({ ...graph, devices: graph.devices.map(old => old.id === d.id ? d : old) });
  else if (w) commit({ ...graph, wires: graph.wires.map(old => old.id === w.id ? w : old) });
  else if (l) commit({ ...graph, labels: (graph.labels || []).map(old => old.id === l.id ? l : old) });
  else if (active?.type === 'device' && active.id && !active.moved) {
   const clicked = graph.devices.find(device => device.id === active.id);
   if (clicked && operatingPointFor(clicked.id)) {
    // Give the second click time to enter the symbol before the floating OP window can cover it.
    if(clicked.kind==='X')inspectTimer.current=setTimeout(()=>openMos(clicked),500);
    else openMos(clicked);
   }
  }
  drag.current = null;
  setGroupPreview(null); setMarquee(null); setMoving(null); setEditedWire(null); setEditedLabel(null);
 }
 function wireHandleDown(e: ReactPointerEvent<SVGElement>, w: Wire, index: number, type: 'corner' | 'segment') {
  if(e.button!==0)return;
  svg.current?.focus({preventScroll:true});e.stopPropagation(); const p = point(e); drag.current = { type, id: w.id, index, wire: w, route: wireRoute(w, positions), startX: p.x, startY: p.y, x: 0, y: 0, initialView: view }; svg.current?.setPointerCapture(e.pointerId);
 }
 function addLabel(anchor: Terminal, wire?: Wire, cursor?: Position) {
  const name = labelName.trim(); if (!validLabelName(name)) return setMessage('Label 用字母开头，只含字母、数字、下划线，最长 24 字符；地节点也可用 0。');
  if ((graph.labels || []).length >= 160) return setMessage('最多 160 个 Label');
  const l: NetLabel = { id: crypto.randomUUID(), name, anchor, dx: 12, dy: -16, ...(wire ? { wire: wire.id, at: nearestOnRoute(wireRoute(wire, positions), cursor!).fraction } : {}) };
  commit({ ...graph, labels: [...graph.labels || [], l] }); setSelected({ kind: 'label', id: l.id }); setTool('select');
 }
 function labelDown(e: ReactPointerEvent<SVGGElement>, l: NetLabel) {
  if (e.button !== 0 || tool === 'pan') return;
  if(tool==='probe'||tool==='differential'){e.stopPropagation();pickProbe(l.anchor);return;}
  if (tool === 'wire') {
   const wire = l.wire && graph.wires.find(w => w.id === l.wire);
   if (wire) return wireDown(e, wire);
   e.stopPropagation(); connect(l.anchor); return;
  }
  e.stopPropagation(); setSelectionIds([]);setSelected({ kind: 'label', id: l.id });
  if (tool !== 'select') { setTool('select'); return; }
  trackNetClick(e, l.anchor);
  const p = point(e); drag.current = { type: 'label', id: l.id, startX: p.x, startY: p.y, x: l.dx, y: l.dy, initialView: view, label: l }; svg.current?.focus({preventScroll:true}); svg.current?.setPointerCapture(e.pointerId);
 }
 function finishWire(t: Terminal, base = graph) {
  if (!startPin || pinKey(startPin) === pinKey(t)) { setStartPin(null); setDraftPoints([]); return; }
  if (base.wires.length >= 240) return setMessage('首版最多 240 条连接');
  const end = pinPositions(base.devices).get(pinKey(t))!, route = orthogonalRoute([positions.get(pinKey(startPin))!, ...draftPoints, end], verticalFirst);
  if (!base.wires.some(w => [pinKey(w.a), pinKey(w.b)].includes(pinKey(t)) && [pinKey(w.a), pinKey(w.b)].includes(pinKey(startPin)))) commit({ ...base, wires: [...base.wires, { id: crypto.randomUUID(), a: startPin, b: t, ...(draftPoints.length ? { points: route.slice(1, -1) } : {}) }] });
  else if (base !== graph) commit(base);
  setStartPin(null); setDraftPoints([]);
 }
 function wireDown(e: ReactPointerEvent<SVGGElement>, w: Wire) {
  if (e.button !== 0 || tool === 'pan') return;
  e.stopPropagation(); const p = point(e); svg.current?.focus({preventScroll:true});
  if(tool==='probe'||tool==='differential'){pickProbe(w.a);return;}
  if (tool === 'label') return addLabel(w.a, w, p);
  if (tool === 'wire') {
   if (graph.devices.length >= 80 || graph.wires.length >= 238) return setMessage('器件或连线数量已达上限');
   const hit = nearestOnRoute(wireRoute(w, positions), p).point;
   const cursor = { x: snap(hit.x), y: snap(hit.y) }, adjusted = nearestOnRoute(wireRoute(w, positions), cursor).point;
   const branch = branchWire(graph, w, adjusted, crypto.randomUUID());
   if (startPin) finishWire(branch.terminal, branch.graph);
   else { if (branch.graph !== graph) commit(branch.graph); setStartPin(branch.terminal); setDraftPoints([]); setPointer(adjusted); }
   return;
  }
  setSelectionIds([]);setSelected({ kind: 'wire', id: w.id }); setProbe(pinKey(w.a));
  if (tool === 'select') {
   trackNetClick(e,w.a);
   const route=wireRoute(w,positions),hit=nearestOnRoute(route,p);
   drag.current={type:'segment',id:w.id,index:hit.segment,wire:w,route,startX:p.x,startY:p.y,x:0,y:0,initialView:view};
   svg.current?.setPointerCapture(e.pointerId);
  }
 }
 function connect(t: Terminal) {
  if(tool==='probe'||tool==='differential'){pickProbe(t);return;}
  setPairedProbe(null);setProbe(pinKey(t));
  if (tool === 'select') {
   setSelected({kind:'device', id:t.device, pin:t.pin});
   setSelectionIds([t.device]);
  }
  if (tool === 'label') return addLabel(t);
  if (tool !== 'wire') return;
  if (!startPin) { const p = positions.get(pinKey(t)); if (p) setPointer({ x: p.x, y: p.y }); setStartPin(t); setDraftPoints([]); return; }
  finishWire(t);
 }
 function remove() {
  if(selectionIds.length>1&&selected?.kind==='device'){commit(deleteSelection(graph,selectionIds));setSelectionIds([]);setSelected(null);return;}
  if (!selected) return;
  const wires = graph.wires.filter(w => selected.kind === 'wire' ? w.id !== selected.id : selected.kind === 'device' ? w.a.device !== selected.id && w.b.device !== selected.id : true), wireIds = new Set(wires.map(w => w.id));
  commit({ ...graph, devices: graph.devices.filter(d => selected.kind !== 'device' || d.id !== selected.id), wires, labels: (graph.labels || []).filter(l => (selected.kind !== 'label' || l.id !== selected.id) && (selected.kind !== 'device' || l.anchor.device !== selected.id) && (!l.wire || wireIds.has(l.wire))) }); setSelected(null);setSelectionIds([]);
 }
 function changeDevice(key: string, value: string) { if (selectedDevice) commit({ ...graph, devices: graph.devices.map(d => d.id === selectedDevice.id ? { ...d, values: { ...d.values, [key]: value } } : d) }); }
 function changeInstanceValue(key: string, value: string) {
  if (!selectedDevice) return;
  const instanceValues={...selectedDevice.instanceValues};
  if(value==='') delete instanceValues[key];
  else instanceValues[key]=value;
  commit({...graph,devices:graph.devices.map(d=>d.id===selectedDevice.id?{...d,instanceValues:Object.keys(instanceValues).length?instanceValues:undefined}:d)});
 }
 function analysis(patch: Partial<Analysis>) { commit({ ...graph, analysis: { ...graph.analysis, ...patch } }); }
 function duplicate(){try{const copy=copySelection(graph,selectionIds);commit(copy.graph);setSelectionIds(copy.ids);setSelected({kind:'device',id:copy.ids[0]});setMessage('已复制所选器件及内部连线；普通 Label 已重命名，外部连线未复制。');}catch(e){setMessage((e as Error).message);}}
 function mirror(){try{commit(transformSelection(graph,selectionIds,'mirror'));}catch(e){setMessage((e as Error).message);}}
 function rotate() { if(selectionIds.length>1){try{commit(transformSelection(graph,selectionIds,'rotate'));}catch(e){setMessage((e as Error).message);}return;}if (selectedDevice) commit({ ...graph, devices: graph.devices.map(d => d.id === selectedDevice.id ? { ...d, rotation: (d.rotation + 90) % 360 } : d) }); }
 function centerCanvas(points:Position[]){
  if(!points.length)return;
  if(!frame&&!drawingVisible)openPane('editor');
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
  const w=Math.max(420,right-left+180,(bottom-top+160)*1.6),h=w/1.6;
  setView({x:(left+right-w)/2,y:(top+bottom-h)/2,w,h});
  requestAnimationFrame(()=>{svg.current?.scrollIntoView({block:'nearest'});svg.current?.focus({preventScroll:true});});
 }
 function locateDevice(id:string,terminal?:Terminal){
  const device=graph.devices.find(d=>d.id===id);
  if(!device)return;
  cancel();clearNetHighlight();setSelected({kind:'device',id,pin:terminal?.pin});setSelectionIds([id]);
  setProbe(terminal?pinKey(terminal):'');
  const position=terminal&&positions.get(pinKey(terminal));
  centerCanvas(position?[position]:[device,...pins(device)]);
 }
 function locateNets(positive:string,negative='0'){
  const entries=Object.entries(compiled.pinNodes);
  const positivePin=entries.find(([,net])=>net===positive);
  if(!positivePin)return;
  cancel();clearNetHighlight();setProbe(positivePin[0]);setLockedAnchor(positivePin[0]);
  setSelected(null);setSelectionIds([]);
  setPairedProbe({graph,positive,negative});
  const belongs=(net:string)=>net===positive||negative!=='0'&&net===negative;
  const points=entries.filter(([,net])=>belongs(net)).flatMap(([key])=>positions.get(key)??[]);
  for(const wire of graph.wires)if(belongs(compiled.pinNodes[pinKey(wire.a)]))points.push(...wireRoute(wire,positions));
  centerCanvas(points);
 }
 function addVoltageOutput(positive:string,negative='0'){
  const label=negative==='0'?'V('+positive+')':'V('+positive+','+negative+')';
  const existing = testSetup.outputs.find(o=>o.kind==='voltage'&&o.positive===positive&&o.negative===negative);
  if(existing){
   if(!existing.enabled)setTestSetup(v=>withExperimentOutputs(v,v.outputs.map(o=>o.id===existing.id?{...o,enabled:true}:o)));
   setMessage(label+(existing.enabled?' 已在输出列表中':' 已重新启用'));
   return true;
  }
  if(testSetup.outputs.length>=12){setMessage('最多 12 个输出');return false;}
  const output={...defaultOutput(positive,crypto.randomUUID()),label,negative};
  setTestSetup(v=>withExperimentOutputs(v,[...v.outputs,output]));setMessage('已添加 '+label+' 到波形与指标。');return true;
 }
 function pickProbe(terminal:Terminal){
  const node=compiled.pinNodes[pinKey(terminal)];
  if(!node)return;
  if(configurationMismatch){setMessage('请先在仿真控制台新建测试或核对后沿用配置。');return;}
  if(tool==='differential'&&!pendingProbe){
   clearNetHighlight();setMessage('');setFirstProbe({graph,node});setProbe(pinKey(terminal));return;
  }
  const positive=pendingProbe??node,negative=pendingProbe?node:'0';
  if(pendingProbe&&positive===negative){setMessage('正负端是同一网络，请选择另一端。');return;}
  const label=negative==='0'?'V('+positive+')':'V('+positive+','+negative+')';
  const markPair=()=>{
   setSpecSnapshotId(null);setFirstProbe(null);setPairedProbe({graph,positive,negative});
   const positivePin=Object.keys(compiled.pinNodes).find(key=>compiled.pinNodes[key]===positive);
   if(positivePin)setProbe(positivePin);
  };
  if(addVoltageOutput(positive,negative))markPair();
 }
 function probeFromOutput(node:string,negative='0',jump=false){
  if(stale||configurationMismatch)return;
  if(jump){locateNets(node,negative);return;}
  const entry=Object.entries(compiled.pinNodes).find(([,net])=>net===node);
  if(entry){setProbe(entry[0]);setPairedProbe({graph,positive:node,negative});}
 }
 function applyRun(run:WorkbenchRun){setFailedRun(run.state==='failed'?run:null);setAttemptProvenance(run.provenance??run.result?.provenance);setSpecSnapshotId(null);if(run.result){setResult(run.result);setFailure('');setLog(run.result.log);setAttemptAt(run.at);}else{setFailure(run.error||'任务失败');setLog(run.log||null);setAttemptAt(run.at);}}
 function inspectRun(run:WorkbenchRun,jump=false,showSavedSpecs=false){
  savedHistory.select(run.id);applyRun(run);
  if((showSavedSpecs||!!run.calculatorNotes||!!run.setup?.calculations?.length)&&run.result&&(run.setup?.outputs.length||run.setup?.calculations?.length||run.calculatorNotes))setSpecSnapshotId(run.id);
  if(jump||!run.result)openPane(run.result?'plot':'raw');
 }
 function loadPoint(next:Schematic,setup:ExperimentSetup){
  commit(next);clearNetHighlight();cancel();setSelected(null);setSelectionIds([]);setMosPath(null);setTestSetup(setup);setProbe('');fit(next);
  setMessage('已载入该点电路与测试条件，扫描已关闭，可单点复现。');
 }
 function restoreRun(run:WorkbenchRun){try{openPane('editor');const restored=runTestbench(run);loadPoint(restored.graph,restored.setup);applyRun(run);setPinnedRun(null);setPinnedResult(null);setFollowLatest(true);setTemporaryOutputs(null);setBrowserLocation(undefined);}catch(e){setMessage((e as Error).message);}}
 function recordRun(run:WorkbenchRun){
  const provenance=run.provenance??run.result?.provenance;
  const frozen:WorkbenchRun={...run,...(provenance?{provenance,buildId:run.buildId??provenance.buildId,courseVersion:run.courseVersion??provenance.courseVersion}:{})};
  savedHistory.record(frozen);applyRun(frozen);
 }
 const historyRestored=useRef(false);
 useEffect(()=>{if(!savedHistory.loaded||historyRestored.current)return;historyRestored.current=true;
  if(work.project){
   const selected=runs.find(r=>r.id===savedHistory.history.activeId);
   if(selected?.state==='failed'&&selected.snapshot&&schematicDesignKey(selected.snapshot)===schematicDesignKey(graph)){
    const prior=runs.find(r=>r.result&&schematicDesignKey(r.result.snapshot)===schematicDesignKey(graph));
    if(prior)applyRun(prior);else setResult(null);
    applyRun(selected);return;
   }
   const active=runs.find(r=>r.id===savedHistory.history.activeId&&r.result&&resultMatchesCircuit(graph,r.result))??runs.find(r=>r.result&&resultMatchesCircuit(graph,r.result));if(active)applyRun(active);else{setResult(null);setFailure('');setLog(null);setAttemptAt('');}return;}
  const active=runs.find(r=>r.id===savedHistory.history.activeId);if(active?.state==='failed'){const prior=runs.find(r=>r.result);if(prior)applyRun(prior);}if(active)applyRun(active);
 },[savedHistory.loaded,runs,savedHistory.history.activeId,work.project,graph]);
 function openProjectCell(next: Schematic) {
  openPane('editor');
  setSpecSnapshotId(null);clearNetHighlight();
  cancel();setPast([]);setFuture([]);setSelected(null);setSelectionIds([]);setProbe('');setMosPath(null);setDrawer(null);setShowOp(false);fit(next);
  setFailure('');setLog(null);setAttemptAt('');setResult(null);
  const matching=runs.find(run=>run.result&&resultMatchesCircuit(next,run.result));
  savedHistory.select(matching?.id??null);
  if(matching)applyRun(matching);
 }
 function saveProject(next: Project,reopen: boolean) {
  work.save(next);
  if(reopen)openProjectCell(next.cells.find(cell=>cell.id===next.active)!.graph);
 }
 function saveCellCopy(next: Schematic) {
  if(!work.project)throw Error('请先创建工作台工程');
  if(work.dirty||busy)throw Error('请先结束仿真并保存当前电路');
  if(work.project.cells.length>=maxProjectCells)throw Error(`项目最多 ${maxProjectCells} 个电路单元`);
  const cell=newProjectCell(next);
  saveProject({...work.project,active:cell.id,cells:[...work.project.cells,cell]},true);
 }
 function updateLibrary(next:SubcircuitDefinition[]) {
  if(!work.project){setLegacyLibrary(next);return;}
  if(work.dirty)throw Error('请先保存当前电路再修改工程库');
  saveProject({...work.project,library:next},false);
 }
 function packageProjectCell(next:Schematic, definitions:SubcircuitDefinition[]) {
  if(!work.project||!work.working)throw Error('找不到当前工作台工程');
  if(work.dirty)throw Error('请先保存当前电路再修改工程库');
  const cell=validateWorkbenchCell({...work.working,graph:next});
  saveProject({...work.project,cells:work.project.cells.map(item=>item.id===cell.id?cell:item),library:definitions},false);
  if(next!==graph){setPast(v=>[...v.slice(-59),graph]);setFuture([]);cancel();fit(next);setSelected(null);setProbe('');}
 }
 function fit(target=graph){setView(fittedView(target));}
 function zoom(factor: number) { setView(previous => zoomView(previous, factor)); }
 async function runCalculatorExample(id:CalculatorExample){
  if(busy||!savedHistory.loaded||frame)return;
  const {graph:exampleGraph,setup}=calculatorExample(id);
  loadPoint(exampleGraph,setup);setSpecSnapshotId(null);setResult(null);setMessage('已载入计算器实例 · '+calculatorExamples[id].title);
  await simulate(exampleGraph,setup,calculatorExamples[id].title,'calculator');
 }
 async function simulate(source=graph,config=configurationMismatch?undefined:testSetup,label='快捷',presentation:ResultView='plot') {
  prepareResults(presentation);
  const snapshot=structuredClone(source),setup=config&&structuredClone(config); setBusy(true); setFailure(''); setLog(null); setAttemptProvenance(undefined);setAttemptAt(new Date().toISOString());
  try { const response = await postSimulation<CircuitResult>('/api/schematic', { graph: snapshot }); recordRun({id:crypto.randomUUID(),label:`${label} ${response.analysis.kind.toUpperCase()}`,point:'快捷配置',setup,at:response.at,state:'done',result:response}); }
  catch (e) {
   const error=e instanceof Error?e.message:'仿真失败';
   const log=e instanceof SimulationRequestError?e.log||'':error;
   const provenance=e instanceof SimulationRequestError?e.provenance:undefined;
   recordRun({id:crypto.randomUUID(),label:label+' '+snapshot.analysis.kind.toUpperCase(),point:'快捷配置',setup,at:new Date().toISOString(),state:'failed',...attemptEvidence(e,snapshot),error:error.slice(0,2000),log,...(provenance?{provenance}:{})});
  }
  finally { setBusy(false); }
 }
 async function importFile(file?: File) {
  if (!file) return;
  try { if (file.size > 2097152) throw Error('电路文件最多 2 MiB'); const next = validateSchematic(JSON.parse(await file.text())); clearNetHighlight(); commit(next); setSelected(null);setSelectionIds([]); setMosPath(null); fit(next); openPane('editor');setMessage('已导入电路，可撤销恢复之前的电路。'); }
  catch (e) { setMessage(e instanceof Error ? e.message : '无法导入电路'); }
 }
 function example(name: 'rc' | 'mos' | 'inverter' | 'blank' | ExtraExampleName) { openPane('editor'); const extra = extraExampleNames.includes(name as ExtraExampleName), next = extra ? advancedSchematicExample(name as ExtraExampleName) : schematicExample(name as 'rc' | 'mos' | 'inverter' | 'blank'); clearNetHighlight(); commit(next); if(name==='folded-cascode'||name==='folded-offset-mc')setTestSetup(foldedWorkbenchSetup(next,name==='folded-offset-mc')); if(name==='sram-array')setTestSetup(sramArrayWorkbenchSetup(next)); if(name==='sc-integrator'||name==='sc-integrator-dual')setTestSetup(scIntegratorWorkbenchSetup(next)); setSelected(null); setMosPath(null); setSelectionIds([]); setProbe(extra ? extraExamples[name as ExtraExampleName].probe : ''); setView(initialView); setShowOp(false); if (name !== 'blank') fit(next); cancel(); }
 const netDescriptions = (net: string, c = compiled, g = graph) => g.devices.flatMap(d => localPins(d).filter(p => c.pinNodes[`${d.id}:${p.pin}`] === net).map(p => `${d.id}.${p.pin.toUpperCase()}`)).join(' · ');
 const resultNode = resultNet && resultNet !== '0' && result?.nodes.includes(resultNet) ? resultNet : result?.nodes.at(-1);
 const browserProbe=browserResult?.nodes.includes(resultNode??'')?resultNode:browserResult?.nodes.at(-1)??compiled.nodes.at(-1);
 const treeOutputs=useMemo(()=>browserOutputs.length||!browserProbe?browserOutputs:[defaultOutput(browserProbe)],[browserOutputs,browserProbe]);
 const nodeIndex = result?.nodes.indexOf(resultNode || '') ?? -1;
 const waveSeries = useMemo(() => {
  if (pane!=='plot' || !probePlotOpen || !result || nodeIndex < 0) return [];
  // Plot reduces the visible path only. Keep narrow spikes and all cursor samples.
  const rows = result.rows;
  if (result.analysis.kind === 'ac') return [
   { label: `${resultNode} · 幅度`, color: colors[0], points: rows.map(r => ({ x: Math.log10(r[0]), y: 20 * Math.log10(Math.max(1e-30, Math.hypot(r[nodeIndex * 2 + 1], r[nodeIndex * 2 + 2]))) })) },
   { label: `${resultNode} · 相位`, color: colors[1], points: rows.map(r => ({ x: Math.log10(r[0]), y: Math.atan2(r[nodeIndex * 2 + 2], r[nodeIndex * 2 + 1]) * 180 / Math.PI })) },
  ];
  return [{ label: `V(${resultNode})`, color: colors[0], points: rows.map(r => ({ x: r[0], y: r[nodeIndex + 1] })) }];
 }, [pane,probePlotOpen,result, nodeIndex, resultNode]);
 const isAc = result?.analysis.kind === 'ac';
 const scSamples = useMemo(() => pane==='raw'&&result ? measureScIntegrator(result) : [], [pane,result]);
 const sramSamples = useMemo(() => pane==='raw'&&result ? measureSramArray(result) : [], [pane,result]);
 const stressCell = graph.devices.find(device => device.id === weakWriteCell && device.cell === 'sl_sram_6t');
 const weakWrite = stressCell?.instanceValues?.['MAL.w'] === weakWriteWidth && stressCell.instanceValues['MAR.w'] === weakWriteWidth;
 const customAccessWidths = !weakWrite && (stressCell?.instanceValues?.['MAL.w'] !== undefined || stressCell?.instanceValues?.['MAR.w'] !== undefined);
 return <div className={`sch-app ${focused?'is-focused':''}`} data-density={layout.density} data-hierarchy={!!frame} data-pane={pane} data-files-open={showFiles} data-layout-open={showLayout} onKeyDown={e => {
  if (e.key === 'Escape' && rightDrag.current) { e.preventDefault(); rightDrag.current.cancelled = true; setZoomBox(null); return; }
  if (e.key === 'Escape') {
   clearNetHighlight();
   if(drag.current){e.preventDefault();cancel();return;}
  }
  if(e.key==='Escape'&&drawer&&!libraryMode&&!contextMenu){e.preventDefault();closeDrawer();return;}
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
  if(!drawingVisible||pane!=='editor'&&!frame&&!e.currentTarget.querySelector('.wb-drawing')?.contains(e.target as Node))return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();setSelectionIds(graph.devices.map(d=>d.id));setSelected(graph.devices.length?{kind:'device',id:graph.devices[0].id}:null);}
  else if(e.ctrlKey||e.metaKey||e.altKey||e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement)return;
  else if (e.key === 'Escape') cancel();
  else if (e.key === 'Shift' && startPin && !e.repeat) { e.preventDefault(); setVerticalFirst(v => !v); }
  else if (e.key === 'Backspace' && startPin) { e.preventDefault(); setDraftPoints(v => v.slice(0, -1)); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
  else if (e.key.toLowerCase() === 'r') rotate();
  else if(e.key.toLowerCase()==='c'){e.preventDefault();duplicate();}
  else if(e.key.toLowerCase()==='m'){e.preventDefault();mirror();}
  else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&selectionIds.length){e.preventDefault();try{commit(transformSelection(graph,selectionIds,'move',{x:e.key==='ArrowLeft'?-20:e.key==='ArrowRight'?20:0,y:e.key==='ArrowUp'?-20:e.key==='ArrowDown'?20:0}));}catch(err){setMessage((err as Error).message);}}
  else if (e.key.toLowerCase() === 'f') { e.preventDefault(); fit(); }
  else if (!frame && e.key.toLowerCase() === 'p') { setTool('probe');setStartPin(null);setDraftPoints([]); }
  else if (e.key.toLowerCase() === 'w') { setTool('wire'); setStartPin(null); setDraftPoints([]); }
  else if (e.key.toLowerCase() === 'l') { setTool('label'); setStartPin(null); }
 }}>
  {!frame&&<header className="wb-command-head">
   <div className="wb-title-row"><a href={courseLink} aria-label="返回课程"><ArrowLeft size={15} aria-hidden="true"/>课程</a><h1><Microchip size={20} aria-hidden="true"/>电路工作台</h1><span className="wb-active-design" title={graph.title}>{graph.title||'未命名电路'}</span>
    <div className="wb-head-actions"><button aria-expanded={showResources} onClick={()=>setShowResources(v=>!v)}><Cpu size={15} aria-hidden="true"/>资源</button><button aria-controls="workbench-files" aria-expanded={showFiles} onClick={()=>{setShowFiles(v=>!v);setShowLayout(false);}}><FolderOpen size={15}/>文件</button><button onClick={()=>setShowProject(true)} aria-haspopup="dialog"><Boxes size={15} aria-hidden="true"/>工程</button>
    <button aria-expanded={showLayout} aria-controls="workbench-layout-options" onClick={()=>{setShowLayout(v=>!v);setShowFiles(false);}}><Settings2 size={15}/>布局</button></div></div>
   <div className="sch-filebar" id="workbench-files" hidden={!showFiles}><label>电路名称<input aria-label="电路名称" value={graph.title} maxLength={100} onChange={e => commit({ ...graph, title: e.target.value })}/></label><button onClick={() => example('blank')}>新建</button><button onClick={() => { try { download('signal-lab-circuit.json', JSON.stringify(validateSchematic(graph), null, 2), 'application/json'); } catch (e) { setMessage(String(e)); } }}>导出电路</button><button onClick={() => fileInput.current?.click()}>导入电路</button><input ref={fileInput} hidden type="file" accept=".json" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = ''; }}/></div>
   <div id="workbench-layout-options" hidden={!showLayout} className="wb-layout-options" role="group" aria-label="工作区布局选项"><label>结果显示<select aria-label="结果显示方式" value={resultSettings.placement} onChange={e=>{const placement=e.target.value as 'popup'|'inline';setResultSettings(v=>({...v,placement}));if(resultWindow.mode!=='closed'){if(placement==='inline')resultWindow.embed();else resultWindow.open();}}}><option value="popup">独立结果窗口</option><option value="inline">内嵌工作区</option></select></label><label>显示密度<select aria-label="显示密度" value={layout.density??'standard'} onChange={e=>setLayout({...layout,density:e.target.value as typeof layout.density})}><option value="compact">紧凑</option><option value="standard">标准</option><option value="comfortable">舒适</option></select></label><label>工作区<select aria-label="工作区视图" value={pane==='plot'?plotMode:'schematic'} onChange={e=>{const mode=e.target.value as typeof layout.mode;setStackRequested(mode==='stack');setLayout(v=>({...v,mode}));openPane(mode==='schematic'?'editor':'plot');}}><option value="schematic">仅原理图</option><option value="waveforms">仅波形</option><option value="split">电路与波形分屏</option><option value="stack">电路与波形上下排列</option></select></label><button onClick={()=>{setLayout(defaultWorkspaceLayout);setDocksEngaged(false);openPane('editor');}}>复位工作区布局</button></div>
   <div className="wb-command-row"><nav className="wb-tool-views" aria-label="工作台工具">{workspaceViews.map(({id,label,icon:Icon})=><button key={id} aria-pressed={pane===id} onClick={()=>openPane(id)}><Icon size={16} aria-hidden="true"/>{label}</button>)}</nav>
   <div className="wb-run-strip">
    <span role="status" className="wb-engine-state" title={failure||undefined} data-ready={connection.status==='ready'} data-state={busy?'busy':failure?'error':stale&&result?'stale':connection.status}>
     {busy?'求解中':failure?'求解失败':stale&&result?'历史结果':result?'结果就绪':connection.status==='ready'?'ngspice 就绪':connection.status==='checking'?'检查引擎…':'引擎未连接'}
    </span>
    <button className="wb-quick-run" disabled={busy||!savedHistory.loaded||!!compiled.errors.length} aria-busy={busy}
     onClick={()=>void simulate()} aria-label="运行快捷仿真" title="使用原理图中的分析设置运行 ngspice">
     {busy?<LoaderCircle size={15} aria-hidden="true"/>:<Play size={14} aria-hidden="true" fill="currentColor"/>}
     {busy?'运行中':'快捷运行 '+graph.analysis.kind.toUpperCase()}
    </button>
   </div></div>
  </header>}
  {showResources&&<WorkbenchResources onClose={()=>setShowResources(false)}/>}
  {drawingVisible&&<div className="wb-controlbar"><div className="sch-view-options" role="group" aria-label="工作台布局">
   <button aria-pressed={showLibrary} aria-controls="workbench-library" onClick={e=>toggleDock('library',e.currentTarget)}><PanelLeft size={15}/>器件库</button><button aria-pressed={showProperties} aria-controls="workbench-properties" onClick={e=>toggleDock('properties',e.currentTarget)}><PanelRight size={15}/>{frame?'器件属性':'属性与仿真'}</button>
   {(showLibrary||showProperties||focused)&&<button className="wb-desktop-only" aria-pressed={focused} onClick={()=>setFocused(v=>!v)}><Focus size={15}/>{focused?'退出专注':'画布专注'}</button>}
  </div>{Boolean(connection.queue?.waiting)&&<span className="wb-queue-indicator" role="status">仿真队列 · {connection.queue!.running} 运行 / {connection.queue!.waiting} 等待</span>}</div>}
  {!frame&&work.project&&<div className="wb-project-path"><button onClick={()=>setShowProject(true)} title="打开工程电路列表">{work.project.name}</button><span aria-hidden="true">/</span><span>{graph.title||'未命名电路'}</span></div>}
  {!frame&&work.orphan&&<p className="wb-project-notice">原工程已变化或草稿未通过校验。已保留原草稿，处理前无法暂存新草稿。<button onClick={()=>download('project-recovery.json',work.orphan!,'application/json')}>导出原草稿</button>
   <button onClick={()=>{if(window.confirm('确定丢弃无法自动恢复的原草稿吗？此操作无法撤销。'))work.discardOrphan();}}>丢弃原草稿</button></p>}
  {!frame&&work.dirty&&<div className="button-row">
   <button onClick={work.retry}>重试保存工程</button>
   <button onClick={()=>download('workbench-cell-draft.json',JSON.stringify(work.working,null,2),'application/json')}>导出当前草稿</button>
  </div>}
  {!frame&&work.error&&<p className="wb-project-notice" role="status">{work.dirty?'工程编辑尚未保存。':''}{work.error} {work.dirty&&<button onClick={()=>{const cell=work.discardDraft();if(cell)openProjectCell(cell.graph);}}>恢复已保存版本</button>}</p>}
  {!frame&&!work.project&&(legacyDraft.unreadable||legacyDraft.error)&&<p className="wb-project-notice" role="status" aria-label="原理图保存状态">
   {legacyDraft.unreadable?'本地图纸无法读取，原始数据已保留。当前图纸仅供临时编辑。':'原理图尚未保存。'}
   {legacyDraft.error} {legacyDirty&&<button onClick={()=>download('schematic-draft.json',JSON.stringify(legacyGraph,null,2),'application/json')}>导出当前草稿</button>} {legacyDirty&&'草稿仅保留在当前页面，刷新会丢失未保存的修改。'}
   {legacyDraft.unreadable?<><button onClick={()=>download('signal-lab-schematic-original.json',legacyDraft.raw!,'application/json')}>导出原始数据</button>
    <button onClick={()=>setLegacyGraph(legacyGraph,true)}>备份原始数据并保存当前图纸</button></>:
    legacyDirty&&<button onClick={()=>{legacyDraft.discard();openProjectCell(legacyDraft.saved);}}>恢复已保存版本</button>}
  </p>}
  <div className="wb-workspace" data-mode={displayMode} ref={workspace} style={{'--drawing-ratio':`${liveRatio??layout.ratio}%`} as CSSProperties}><div className="wb-drawing" hidden={!drawingVisible} role="region" aria-label="原理图工作区" tabIndex={0}>
  <div className="sch-layout" data-library-open={!narrow&&showLibrary} data-properties-open={!narrow&&showProperties}>
   <aside id="workbench-library" className="sch-library wb-drawer" hidden={!showLibrary} tabIndex={-1}><button className="wb-drawer-close wb-mobile-only" onClick={closeDrawer}>关闭器件库</button><h2>器件库</h2><p>选择器件，再点击画布放置</p><div className="sch-palette">{(['NMOS', 'PMOS', 'R', 'C', 'L', 'I', 'S', 'GND', 'J'] as DeviceKind[]).map(k => <button className={tool === 'place' && placing.kind === k ? 'active' : ''} key={k} onClick={() => { setPlacing({ kind: k }); setTool('place'); setStartPin(null); if(narrow){setDrawer(null);svg.current?.focus({preventScroll:true});} }}><svg className="sch-palette-symbol" viewBox="-52 -48 104 104" aria-hidden="true"><Symbol device={newDevice(k,'palette',0,0)}/></svg><span>{deviceNames[k]}</span></button>)}{['VDC', 'VAC', 'VPULSE', 'VSIN'].map(preset => <button key={preset} onClick={() => { setPlacing({ kind: 'V', preset }); setTool('place'); setStartPin(null); if(narrow){setDrawer(null);svg.current?.focus({preventScroll:true});} }}>{preset}</button>)}</div><h2>子电路 symbol</h2><div className="sch-user-cells">{library.map(cell => <button key={cell.id} title={`${cell.library}/${cell.name}`} onClick={() => chooseCell(cell)}>{cell.name} · {cell.ports.length} 端</button>)}</div>{!frame&&<button onClick={() => { cancel(); setInspectCell(null); setLibraryMode('manage'); }}>管理 / 导入库</button>}{!frame&&<><h2>入门电路</h2><button onClick={() => example('rc')}>RC 低通 / 阶跃</button><button onClick={() => example('mos')}>MOS 共源放大器</button><button onClick={() => example('inverter')}>CMOS 反相器</button>{extraExampleNames.map(name => <button key={name} onClick={() => example(name)}>{extraExamples[name].title}</button>)}<p>载入示例可撤销。工程单位：k、meg、m、u、n、p；1u = 10⁻⁶。</p></>}</aside>
   <section className="sch-editor" id="workbench-editor" aria-label="原理图编辑器">{frame&&<HierarchyEditBar key={frames.map(f=>f.instance.id).join('/')} trail={[...(work.project?[work.project.name]:[]),rootGraph.title,...frames.map(f=>f.instance.id)]}
    source={frame.source} instance={frame.instance} draft={frame.draft} dirty={draftDirty}
    current={{root:rootId,path:frame.instance.id}} choices={()=>{
     const choices=findEditInstances(editRoots(),frame.source,frame.parent.definitions??[]);
     if(frames.length===1)return choices;
     const title=[rootGraph.title,...frames.slice(0,-1).map(f=>f.instance.id)].join(' / ');
     return choices.map(ref=>({...ref,title}));
    }}
    onPort={(name,anchor)=>editDraft({...frame.draft,ports:frame.draft.ports.map(p=>p.name===name?{...p,anchor}:p)})}
    onReturn={()=>leaveInstance()} onSave={saveInstance}/>}<div className="sch-toolbar"><div className="sch-tool-group" role="group" aria-label="绘图工具">{([['select', '选择 / 拖动',MousePointer2], ['wire', '连线',Cable], ['pan', '平移',Hand], ['label','放置 Label L',Tag], ['probe', '添加电压探针',Crosshair], ['differential','差分探针',Diff]] as const).filter(([id])=>!frame||(id!=='probe'&&id!=='differential')).map(([id, label,Icon]) => <button key={id} title={label} aria-pressed={tool === id} className={tool === id ? 'active' : ''} onClick={() => { setTool(id); setStartPin(null); }}><Icon size={15}/>{label}</button>)}</div><div className="sch-tool-group" aria-label="撤销与重做"><button title="撤销" disabled={!past.length} onClick={undo}><Undo2 size={15}/>撤销</button><button title="重做" disabled={!future.length} onClick={redo}><Redo2 size={15}/>重做</button></div><details className="wb-edit-commands" onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false;}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary>更多编辑</summary><div className="wb-edit-popup">{!frame&&<div className="sch-tool-group" role="group" aria-label="子电路工具"><button onClick={() => { cancel(); setLibraryMode('pack'); }}>封装子电路</button><button onClick={() => { cancel(); setInspectCell(null); setLibraryMode('manage'); }}>子电路库</button></div>}<div className="sch-tool-group" role="group" aria-label="编辑工具"><button disabled={!selectedDevice} onClick={rotate}>旋转 R</button><button disabled={!selectionIds.length} onClick={duplicate}>复制 C</button><button disabled={!selectionIds.length} onClick={mirror}>镜像 M</button><button disabled={!selected} onClick={remove}>删除</button><button onClick={e=>{const b=e.currentTarget.getBoundingClientRect();setContextMenu({x:Math.min(innerWidth-225,b.left),y:Math.min(innerHeight-355,b.bottom+5)});}}>编辑菜单</button></div></div></details><div className="sch-tool-group sch-view-tools" role="group" aria-label="画布视图"><button onClick={() => zoom(.8)} aria-label="放大画布"><ZoomIn size={16}/></button><output aria-label="工作台缩放比例" title="相对初始图纸比例">{Math.round(initialView.w/view.w*100)}%</output><button onClick={() => zoom(1.25)} aria-label="缩小画布"><ZoomOut size={16}/></button><button onClick={() => fit()}><Maximize2 size={15}/>适配</button><button onClick={()=>setView(initialView)}>复位视图</button></div></div>
    <div className="sch-inspection">
     <SchematicNavigator graph={graph} pinNodes={compiled.pinNodes} markers={compiled.markers} errors={compiled.errors} dcFindings={dcFindings} inCell={!!frame}
      onPin={p=>locateDevice(p.device,p)} onDevice={locateDevice} onNet={locateNets} onCheckMode={setShowCheckPins}/>
     <SchematicSelectionInfo device={selectedDevice} pin={selectedPin} wire={selectedWire} label={selectedLabel}
      pinNodes={compiled.pinNodes} namedWire={!!(selectedWire && namedWireNet(selectedWire))} deviceCount={selectionIds.length}/>
    </div>
    <div className="sch-routing-tools" hidden={tool!=='label'&&tool!=='wire'}><label>Label 名称<input aria-label="待放置 Label 名称" value={labelName} maxLength={24} onChange={e => setLabelName(e.target.value)}/></label><button disabled={!startPin} onClick={() => setVerticalFirst(v => !v)}>转折方向：{verticalFirst ? '先竖后横' : '先横后竖'}</button><span>W 连线 · 空白处定折点 · Shift 换方向 · 点击已有线建立分支</span></div>
    <div className="sch-canvas-stage">
    <svg className={`sch-canvas tool-${tool}`} ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} role="group" aria-label="可编辑电路画布" tabIndex={0} onContextMenu={e => {
      e.preventDefault();
      // Mouse gestures are resolved on pointerup regardless of native contextmenu timing.
      if (e.button !== 2 && !rightDrag.current) openCanvasMenu(e.clientX, e.clientY, (e.target as Element).closest<SVGGElement>('[data-device]')?.dataset.device);
     }} onPointerDownCapture={startRightDrag} onPointerDown={backgroundDown} onPointerMove={pointerMove} onPointerLeave={() => {setHoveredNet(null); netClick.current = null;}} onPointerUp={pointerUp} onLostPointerCapture={e => { if (rightDrag.current?.id === e.pointerId) { rightDrag.current = null; setZoomBox(null); } }} onPointerCancel={() => {rightDrag.current = null; setZoomBox(null); setHoveredNet(null); netClick.current = null;setGroupPreview(null);setMarquee(null); drag.current = null;setMoving(null); setEditedWire(null); setEditedLabel(null); }}>
     <defs><pattern id="sch-grid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r=".8" fill="#334751"/></pattern></defs><rect x={view.x} y={view.y} width={view.w} height={view.h} fill="url(#sch-grid)"/>
     {selectionIds.length>1&&(()=>{const b=selectionBounds(rendering,selectionIds);return b&&<rect className="sch-group-bounds" x={b.left-8} y={b.top-8} width={b.right-b.left+16} height={b.bottom-b.top+16}/>;})()}
     {guideLinks.length > 0 && <g className="sch-net-guides" aria-hidden="true">
      {guideLinks.map(([a, b], index) => <path key={index} d={routePath([a, b])}/>)}
     </g>}
     {rendering.wires.map(w => {
      const path = routePath(wireRoute(w, positions)), net = compiled.pinNodes[pinKey(w.a)], namedNet = namedWireNet(w);
      return <g key={w.id} style={{'--net-color':signalStyle(net??'').color} as React.CSSProperties} data-wire={w.id} data-label-net={namedNet} data-probe-side={net===activePair?.positive&&net?'positive':activePair?.negative!=='0'&&net&&net===activePair?.negative?'negative':undefined} className={`sch-wire ${selected?.kind === 'wire' && selected.id === w.id ? 'selected' : ''} ${currentNet && net === currentNet ? 'probed' : ''} ${namedNet === highlightedNet ? 'net-highlight' : ''}`} onPointerDown={e => wireDown(e, w)}>
       <title>{`${w.a.device}.${w.a.pin} → ${w.b.device}.${w.b.pin} · ${net || '?'}`}</title><path d={path} className="sch-wire-hit"/><path d={path} className="sch-wire-line"/>
      </g>;
     })}
     {tool === 'select' && selectedWire && !previewing && (() => { const w = rendering.wires.find(w => w.id === selectedWire.id)!, route = wireRoute(w, positions); return <g className="sch-wire-handles" data-label-net={namedWireNet(w)}>{route.slice(1, -1).map((p, i) => <circle key={`c${i}`} data-wire-corner={`${w.id}:${i + 1}`} aria-label={`导线折点 ${i + 1}`} cx={p.x} cy={p.y} r="5" onPointerDown={e => wireHandleDown(e, selectedWire, i + 1, 'corner')}/>)}{route.slice(1).map((p, i) => <rect key={`s${i}`} data-wire-segment={`${w.id}:${i}`} aria-label={`导线线段 ${i + 1}`} x={(p.x + route[i].x) / 2 - 4} y={(p.y + route[i].y) / 2 - 4} width="8" height="8" onPointerDown={e => wireHandleDown(e, selectedWire, i, 'segment')}/> )}</g>; })()}
     {rendering.devices.map(d => <g key={d.id} data-device={d.id} transform={`translate(${d.x} ${d.y})`} className={`sch-device ${(selected?.kind === 'device' && selected.id === d.id) || selectionIds.includes(d.id) ? 'selected' : ''}`} role={['NMOS','PMOS','X'].includes(d.kind)?'button':undefined} aria-label={['NMOS','PMOS','X'].includes(d.kind)?`${d.id} ${d.kind} 器件`:undefined} tabIndex={['NMOS','PMOS','X'].includes(d.kind)?0:undefined} onKeyDown={e=>{if((e.key==='Enter'||e.key===' ')&&['NMOS','PMOS','X'].includes(d.kind)){e.preventDefault();e.stopPropagation();setSelected({kind:'device',id:d.id});setSelectionIds([d.id]);if(d.kind==='X')enterInstance(d);else if(!frame)openMos(d);}}} onPointerDown={e => deviceDown(e, d)} onDoubleClick={() => { if(d.kind==='X')enterInstance(d); }}><rect className="sch-device-hit" x={d.kind === 'X' ? -(d.rotation % 180 ? symbolSize(d).height : symbolSize(d).width) / 2 - 10 : -45} y={d.kind === 'X' ? -(d.rotation % 180 ? symbolSize(d).width : symbolSize(d).height) / 2 - 10 : -44} width={d.kind === 'X' ? (d.rotation % 180 ? symbolSize(d).height : symbolSize(d).width) + 20 : 90} height={d.kind === 'X' ? (d.rotation % 180 ? symbolSize(d).width : symbolSize(d).height) + 20 : d.kind === 'GND' || d.kind === 'J' ? 70 : 88}/><Symbol device={d}/><text className="sch-device-name" x={d.kind === 'X' ? 0 : 50} y={d.kind === 'X' ? symbolSize(d).height / 2 + 20 : -15} textAnchor={d.kind === 'X' ? 'middle' : 'start'}>{d.id}</text><MosAnnotation device={d}/>{!['NMOS','PMOS'].includes(d.kind)&&<text className="sch-device-value" x={['R','C','L'].includes(d.kind) && d.rotation % 180 !== 0 ? 0 : 50} y={['R','C','L'].includes(d.kind) && d.rotation % 180 !== 0 ? 36 : d.kind === 'PMOS' && d.rotation === 180 ? 18 : 3} textAnchor={['R','C','L'].includes(d.kind) && d.rotation % 180 !== 0 ? 'middle' : 'start'}>{d.values.value || (d.values.w ? `${d.values.w}/${d.values.l}` : d.kind === 'V' || d.kind === 'I' ? `${d.values.wave} ${d.values.dc}` : '')}</text>}</g>)}
     {marquee&&<rect className="sch-marquee" x={Math.min(marquee.a.x,marquee.b.x)} y={Math.min(marquee.a.y,marquee.b.y)} width={Math.abs(marquee.b.x-marquee.a.x)} height={Math.abs(marquee.b.y-marquee.a.y)}/>}
     {rendering.devices.flatMap(d => pins(d).map(p => { const t = { device: d.id, pin: p.pin }, key = pinKey(t), net = compiled.pinNodes[key], pending = startPin && pinKey(startPin) === key; return <g key={key} className={`sch-pin ${pending ? 'pending' : ''}`} data-located={probe===key||undefined} data-probe-side={net&&net===activePair?.positive?'positive':net&&net!=='0'&&net===activePair?.negative?'negative':undefined} data-pin={key} role="button" aria-label={`${d.id} 引脚 ${p.pin.toUpperCase()}`} tabIndex={0} onPointerDown={e => { if(d.kind==='J'&&tool==='select')deviceDown(e,d);else if(tool!=='pan')e.stopPropagation(); }} onClick={e => { e.stopPropagation(); connect(t); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); connect(t); } }}>{markedPins.has(key)&&<rect className="sch-check-marker" data-check-pin={key} data-check-kind={markedPins.get(key)} x={p.x-8} y={p.y-8} width="16" height="16"/>}<circle className="sch-pin-hit" cx={p.x} cy={p.y} r="10"/><circle className="sch-pin-dot" cx={p.x} cy={p.y} r="3.5"/><text x={p.x + 7} y={p.y - 7}>{d.kind === 'NMOS' || d.kind === 'PMOS' || d.kind === 'S' ? p.pin.toUpperCase() : ''}</text><title>{`${key} · ${net || '?'}${showOp && !stale && result?.operatingPoint[net] !== undefined ? ` · ${result.operatingPoint[net].toPrecision(4)} V` : ''}`}</title></g>; }))}
     {showOp && !stale && rendering.devices.flatMap(d => pins(d).map(p => { const net = compiled.pinNodes[`${d.id}:${p.pin}`]; return result?.operatingPoint[net] === undefined ? null : <text key={`${d.id}:${p.pin}`} className="sch-op-label" x={p.x + 7} y={p.y + 17}>{result.operatingPoint[net].toPrecision(3)} V</text>; }))}
     {(rendering.labels||[]).map(l => { const anchor = labelAnchor(l, rendering, positions), x = anchor.x + l.dx, y = anchor.y + l.dy; return <g key={l.id} style={{'--net-color':signalStyle(compiled.pinNodes[pinKey(l.anchor)]??l.name).color} as React.CSSProperties} data-probe-side={activePair&&compiled.pinNodes[pinKey(l.anchor)]===activePair.positive?'positive':activePair&&activePair.negative!=='0'&&compiled.pinNodes[pinKey(l.anchor)]===activePair.negative?'negative':undefined} data-label={l.id} data-label-net={validLabelName(l.name) ? namedNets?.pinNodes[pinKey(l.anchor)] : undefined} className={`sch-net-label ${selected?.kind === 'label' && selected.id === l.id ? 'selected' : ''} ${highlightedLabelIds.has(l.id) ? 'net-highlight' : ''}`} onPointerDown={e => labelDown(e, l)}><rect className="sch-label-hit" x={x - 2} y={y - 14} width={l.name.length * 7 + 12} height="22"/><path d={`M${anchor.x} ${anchor.y}L${x} ${y + 3}H${x + l.name.length * 7 + 8}`}/><circle cx={anchor.x} cy={anchor.y} r="2.5"/><text x={x + 3} y={y}>{l.name}</text></g>; })}
     {previewing&&<WireDragPreview original={graph} draft={rendering} before={originalPositions} after={positions}/>}
     {zoomBox && <rect className="sch-zoom-box" x={Math.min(zoomBox.a.x, zoomBox.b.x)} y={Math.min(zoomBox.a.y, zoomBox.b.y)}
      width={Math.abs(zoomBox.a.x - zoomBox.b.x)} height={Math.abs(zoomBox.a.y - zoomBox.b.y)}/>}
     {startPin && positions.get(pinKey(startPin)) && <path className="sch-wire-preview" d={routePath(orthogonalRoute([positions.get(pinKey(startPin))!, ...draftPoints, { x: snap(pointer.x), y: snap(pointer.y) }], verticalFirst))}/>}
    {frame?.draft.ports.map(port=>{const pos=positions.get(pinKey(port.anchor));return pos&&<g key={port.name} className="wb-edit-port" pointerEvents="none">
     <circle cx={pos.x} cy={pos.y} r="7"/><text x={pos.x+10} y={pos.y+16}>{port.name}</text></g>;})}
    </svg>
    <SchematicSelectionActions device={selectedDevice?.id} net={!frame?selectedNet:undefined} canProbe={!configurationMismatch&&!stale} canCalculate={!!result&&!result.noise&&result.analysis.kind!=='op'&&!configurationMismatch&&!stale} disabledReason={configurationMismatch?'请在仿真设置中为当前电路新建测试，或核对后沿用配置。':stale?'电路已修改，请重新运行仿真。':!result||result.noise||result.analysis.kind==='op'?'请先运行 AC、DC 或 TRAN 波形仿真。':undefined} hasOperatingPoint={!!selectedOperatingPoint} onProperties={openSelectionProperties} onOperatingPoint={()=>selectedOperatingPoint&&setMosPath(selectedOperatingPoint.path)} onWave={addSelectedWave} onPositive={selectPositive} onCalculation={calculateSelection}/>
    </div><div className="sch-status" role="status">{previewing?'布线预览 · 虚线为原路径，实线为新路径 · 方块为折点，圆环为端点，双环为分支 · Esc 取消':tool==='differential'?(pendingProbe?'正端 '+pendingProbe+' · 请选择负端，Esc 取消':'差分探针 · 点击正端，再点击负端，可选择引脚、导线或 Label'):tool === 'place' ? `放置 ${placing.preset || deviceNames[placing.kind]}：点击画布；Esc 取消` : startPin ? `起点 ${pinKey(startPin)}：点击空白处定折点，点击引脚/已有线完成；Backspace 退一步，Esc 取消` : tool === 'label' ? '点击引脚或导线放置 Label；同名 Label 电气相连。' : tool === 'probe' ? '点击引脚或导线添加电压输出；P 探针 · F 完整适配 · Esc 退出' : tool === 'wire' ? '点击引脚或已有线开始布线；空白处指定折点，Shift 切换转折方向。'  : '选择 / 拖动 · 滚轮缩放 · F 适配'}<span>{graph.devices.length}/80 器件 · {graph.wires.length} 条连接</span>{activePair&&<span className="sch-pair-legend">＋ {activePair.positive}{activePair.negative!=='0'&&<b>− {activePair.negative}</b>}<button onClick={clearNetHighlight}>清除探针标记</button></span>}{!activePair&&lockedNet && <span className="sch-net-lock">已锁定网络 {lockedNet}<button type="button" onClick={clearNetHighlight}>解除高亮 <kbd>Esc</kbd></button></span>}</div>
   </section>
   <aside id="workbench-properties" className="sch-properties wb-drawer" hidden={!showProperties} tabIndex={-1}><button className="wb-drawer-close wb-mobile-only" onClick={closeDrawer}>关闭属性</button><h2>器件属性</h2>{selectedDevice ? <><strong>{selectedDevice.id} · {selectedDevice.kind === 'X' ? selectedDevice.symbol?.name : deviceNames[selectedDevice.kind]}</strong>{selectedDevice.kind === 'X' && <><p>双击 symbol 进入层次编辑，保存时选择更新范围。</p><button onClick={()=>enterInstance(selectedDevice)}>进入实例编辑</button>{!frame&&<button onClick={() => { setInspectCell(selectedDevice.cell!);setLibraryMode('manage'); }}>查看子电路内部</button>}
     {selectedDefinition&&cellParameterTargets(selectedDefinition).length>0&&<details className="wb-instance-parameters" key={selectedDevice.id}><summary>实例参数覆盖 · {Object.keys(selectedDevice.instanceValues??{}).length} 项</summary><p>留空使用定义默认值。W、L 用米，R/C/L 分别用 Ω/F/H。</p>{cellParameterTargets(selectedDefinition).map(({key,value})=><label key={key}>{key} <small>默认 {value}</small><input aria-label={selectedDevice.id+' '+key} maxLength={40} placeholder={value} value={selectedDevice.instanceValues?.[key]??''} onChange={e=>changeInstanceValue(key,e.target.value)}/></label>)}</details>}{selectedDefinition&&<InstanceVersion key={selectedDevice.id+selectedDefinition.id} id={selectedDevice.id} definition={selectedDefinition} choices={library.filter(d=>d.id!==selectedDefinition.id)} onReplace={next=>commit(replaceLibraryCell(graph,selectedDevice.id,next,library))}/>}</>}{['NMOS','PMOS'].includes(selectedDevice.kind)&&<><p>W 为单指宽度，nf 为指数量，m 为并联倍数。等效总宽度 W×nf×m：{selectedMosDimensions?formatMosValue(selectedMosDimensions.totalWidth,'m'):'参数待修正'}。LEVEL=1 按 W×nf 生成 SPICE 宽度，M=m。</p><button onClick={()=>openMos(selectedDevice)} hidden={!!frame}>查看 MOS 工作点</button></>}{Object.entries(selectedDevice.values).filter(([k]) => !['low', 'high', 'delay', 'rise', 'fall', 'width', 'period', 'amplitude', 'frequency'].includes(k) || (selectedDevice.values.wave === 'PULSE' ? !['amplitude', 'frequency'].includes(k) : selectedDevice.values.wave === 'SIN' ? ['amplitude', 'frequency'].includes(k) : false)).map(([k, value]) => <label key={k}>{k === 'wave' ? 'TRAN 激励波形' : valueLabels[k]}{k === 'wave' ? <select value={value} onChange={e => changeDevice(k, e.target.value)}>{['DC', 'PULSE', 'SIN'].map(w => <option key={w}>{w}</option>)}</select> : <input aria-label={`${selectedDevice.id} ${k}`} value={value} maxLength={40} onChange={e => changeDevice(k, e.target.value)}/>}</label>)}<p>引脚与网络</p>{localPins(selectedDevice).map(p => <button key={p.pin} className="sch-net-button" aria-pressed={selectedPin===p.pin} onClick={() => { if (tool === 'select' || tool === 'wire') connect({ device: selectedDevice.id, pin: p.pin }); else setProbe(`${selectedDevice.id}:${p.pin}`); }}>{p.pin.toUpperCase()} → {compiled.pinNodes[`${selectedDevice.id}:${p.pin}`] || '?'}</button>)}{['NMOS', 'PMOS'].includes(selectedDevice.kind) && <p>B 为体端。PMOS 通常接最高电位；NMOS 通常接最低电位。请按实际拓扑接线。</p>}</> : selectedLabel ? <><strong>网络 Label</strong><label>名称<input aria-label="选中 Label 名称" value={selectedLabel.name} maxLength={24} onChange={e => commit({ ...graph, labels: (graph.labels || []).map(l => l.id === selectedLabel.id ? { ...l, name: e.target.value } : l) })}/></label><p>连接到 {pinKey(selectedLabel.anchor)}{selectedLabel.wire ? ' 所在导线' : ''}。同名 Label 不区分大小写，在当前电路中互连。拖动文字只调整位置。</p><button onClick={remove}>删除 Label</button></> : selectedWire ? <><strong>导线</strong><p>{pinKey(selectedWire.a)} → {pinKey(selectedWire.b)}</p><button onClick={remove}>删除这条连接</button><button onClick={() => commit({ ...graph, wires: graph.wires.map(w => w.id === selectedWire.id ? { ...w, points: undefined } : w) })}>恢复自动走线</button><p>圆点：拖动折点。方块：平移整段。端点始终绑定器件；路径与电气连接相互独立。</p></> : <p>点击器件编辑参数，点击引脚选择待测节点。数值使用 SI 单位。</p>}
    {!frame&&<><h2>仿真设置</h2><label>分析类型<select aria-label="分析类型" value={graph.analysis.kind} onChange={e => { const kind = e.target.value as Analysis['kind']; analysis({ kind, ...(kind === 'ac' ? { start: '10', stop: '100meg' } : kind === 'dc' ? { source: graph.devices.find(d => d.kind === 'V' || d.kind === 'I')?.id || '', start: '0', stop: '1.8', step: '10m' } : {}) }); }}>{[['op', 'OP · 直流工作点'], ['dc', 'DC · 电源扫描'], ['ac', 'AC · 小信号频响'], ['tran', 'TRAN · 瞬态']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
    {graph.analysis.kind === 'dc' && <label>扫描源<select aria-label="扫描源" value={graph.analysis.source} onChange={e => analysis({ source: e.target.value })}>{graph.devices.filter(d => ['V', 'I'].includes(d.kind)).map(d => <option key={d.id}>{d.id}</option>)}</select></label>}
    {(graph.analysis.kind === 'dc' || graph.analysis.kind === 'ac') && <>{(['start', 'stop', graph.analysis.kind === 'dc' ? 'step' : 'points'] as const).map(k => <label key={k}>{k === 'start' ? '起点' : k === 'stop' ? '终点' : k === 'step' ? '扫描步长' : '每十倍频点数'}{graph.analysis.kind === 'ac' && k !== 'points' ? '（Hz）' : ''}<input aria-label={`分析 ${k}`} value={graph.analysis[k]} onChange={e => analysis({ [k]: e.target.value })}/></label>)}</>}
    {graph.analysis.kind === 'tran' && <>{(['duration', 'maxStep'] as const).map(k => <label key={k}>{k === 'duration' ? '停止时间（s）' : '最大步长（s）'}<input aria-label={`分析 ${k}`} value={graph.analysis[k]} onChange={e => analysis({ [k]: e.target.value })}/></label>)}</>}
    <button className="sch-run" disabled={busy || !savedHistory.loaded || !!compiled.errors.length} onClick={() => void simulate()}>{busy ? 'ngspice 求解中…' : `▶ 运行 ${graph.analysis.kind.toUpperCase()}`}</button><p>每次先求 DC 工作点。AC 围绕此点线性化；TRAN 使用源的波形参数。</p>{result && <button className="sch-result-jump" onClick={() => openPane('raw')}>{stale ? '查看上次结果 ↓' : `已完成 ${result.analysis.kind.toUpperCase()} · 查看结果 ↓`}</button>}</>}
   </aside>
  </div>
  {message && <p className="sch-notice" role="status">{message}</p>}
  {!frame&&exampleInfo && <details key={exampleInfo.title} className="sch-example-guide"><summary>{exampleInfo.title} · 工作过程与观察提示</summary><p>{exampleInfo.summary}</p><ol>{exampleInfo.steps.map(step => <li key={step}>{step}</li>)}</ol><p className="sch-example-note">{exampleInfo.note}</p>{graph.title === extraExamples['sc-integrator'].title && <p>OTA5 已封装为六端口子电路 symbol，双击可查看内部五管电路。请用 TRAN 查看积分过程；普通 AC 冻结开关的 DC 状态，不能当作周期积分器的频率响应。</p>}
   {graph.title === extraExamples['sram-array'].title && <div className="button-row" role="group" aria-label="SRAM 读写辅助">
    {([['VRAEN','读辅助'],['VWAEN','写辅助']] as const).map(([id,label]) => {
     const source = graph.devices.find(device => device.id === id && device.kind === 'V' && device.values.wave === 'DC');
     if (!source) return null;
     const enabled = sramAssistEnabled(source.values.dc);
     return <button key={id} aria-label={label} aria-pressed={enabled} disabled={busy} onClick={() => {
      commit({...graph,devices:graph.devices.map(device => device === source ? {...device,values:{...device.values,dc:enabled?'0':'1.8'}} : device)});
     }}>{label} {enabled?'已开启':'已关闭'}</button>;
    })}
    {stressCell && <button aria-pressed={weakWrite} disabled={busy || customAccessWidths} title={customAccessWidths?'当前实例有自定义访问管宽度，请在属性中调整':''} onClick={() => {
     const instanceValues = {...stressCell.instanceValues};
     if (weakWrite) {
      delete instanceValues['MAL.w'];
      delete instanceValues['MAR.w'];
     } else {
      instanceValues['MAL.w'] = weakWriteWidth;
      instanceValues['MAR.w'] = weakWriteWidth;
     }
     commit({...graph,devices:graph.devices.map(device => device === stressCell ? {...device,instanceValues} : device)});
    }}>弱写入 01 {weakWrite?'已开启':'已关闭'}</button>}
   </div>}
  </details>}
  </div>
  {!frame&&<><div className="wb-splitter" role="separator" aria-label="电路与波形分屏比例" aria-orientation="vertical" aria-valuemin={35} aria-valuemax={65} aria-valuenow={liveRatio??layout.ratio} tabIndex={0} onPointerDown={e=>{e.preventDefault();resizing.current=true;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(resizing.current&&workspace.current){const r=workspace.current.getBoundingClientRect();setLiveRatio(Math.round(Math.max(35,Math.min(65,(e.clientX-r.left)/r.width*100))));}}} onPointerUp={()=>{resizing.current=false;if(liveRatio!==null)setLayout(v=>({...v,ratio:liveRatio}));setLiveRatio(null);}} onPointerCancel={()=>{resizing.current=false;setLiveRatio(null);}} onKeyDown={e=>{e.stopPropagation();if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();setLayout(v=>({...v,ratio:e.key==='Home'?35:e.key==='End'?65:Math.max(35,Math.min(65,v.ratio+(e.key==='ArrowRight'?1:-1)))}));}}}><span/></div>
  {visited.simulation&&<WorkbenchSimulation onPrepareRun={()=>prepareResults()} autoResults={resultSettings.autoOpen} onAutoResults={autoOpen=>setResultSettings(v=>({...v,autoOpen}))} onShowPlot={()=>openPane('plot')} hidden={pane!=='simulation'} projectCells={work.project?.cells} key={work.project?.active??'legacy'} projectCell={work.project?.active} cellTests={work.working?.tests} onCellTests={work.project?work.setTests:undefined} graph={graph} setup={testSetup} onSetup={setTestSetup} solverSlots={connection.queue?.slots} recommendedParallelism={connection.recommendedParallelism} busy={busy||!savedHistory.loaded} onBusy={setBusy} onGraph={commit} onRun={recordRun} runs={runs} onSelectRun={(run,jump)=>{inspectBrowserRun(run);if(jump)resultWindow.open(resultSettings.placement==='inline');}} onRestoreRun={restoreRun} onLoadPoint={loadPoint} historyStatus={savedHistory.status} activeRunId={savedHistory.history.activeId} onCompare={setReferenceRun} comparisonId={referenceRun?.id}/>}
  <div className="wb-result-inline" hidden={resultWindow.mode!=='embedded'} ref={resultWindow.mount}/>
  <div hidden ref={resultWindow.parking}/>
  {createPortal(<ResultBrowser density={layout.density} mode={resultWindow.mode} blocked={resultWindow.blocked} view={resultView} onView={showResultView}
   onClose={resultWindow.close} onPopup={()=>{setResultSettings(v=>({...v,placement:'popup'}));resultWindow.open();}}
   onEmbed={()=>{setResultSettings(v=>({...v,placement:'inline'}));resultWindow.embed();}}
   onMain={()=>{openPane('editor');resultWindow.focusMain();}}
   busy={busy} failure={browserFailure} result={browserResult} runs={runs}
   activeId={diagnosticRun?.id??selectedBrowserRun?.id??viewedRun?.id} onRun={inspectBrowserRun} follow={followLatest}
   onFollow={follow=>{if(!follow&&!pinnedRun){setPinnedRun(diagnosticRun??viewedRun??null);setPinnedResult(browserResult);}setFollowLatest(follow);if(follow){setPinnedRun(null);setTemporaryOutputs(null);}}}
   outputs={treeOutputs} onSignal={addBrowserSignal}>
   {temporaryOutputs&&browserFrozen&&<p className="rb-notice">临时探针只用于当前结果视图，原运行的验收目标保持只读。</p>}{location?.measurement&&<p className="rb-notice" role="status">原批次测量 · {location.measurement.label} · {formatMosValue(location.measurement.value,location.measurement.unit)} · {({pass:'通过',fail:'未通过',unavailable:'不可判定',info:'未设目标'} as Record<string,string>)[location.measurement.status]??location.measurement.status} · 目标 {location.measurement.lower||'不限'} ～ {location.measurement.upper||'不限'}</p>}<WorkbenchWaveforms requestedDraft={calculatorDraft} requestedFocus={browserFocus} requestedLocation={browserLocation}
    panel={resultWindow.mode==='closed'||resultView==='logs'||resultView==='batches'?null:resultView}
    calculatorOpened={!!visited.calculator} onPanel={showResultView} calculations={browserCalculations}
    onCalculations={calculations=>{if(!browserFrozen&&!browserStale)setTestSetup(v=>({...v,calculations}));const run=selectedBrowserRun?.result?selectedBrowserRun:retainedRun;if(run?.result)savedHistory.saveCalculations(run.id,calculations);}}
    busy={(!selectedBrowserRun&&busy)||!savedHistory.loaded||!!frame} onExample={id=>void runCalculatorExample(id)}
    outputsOpen={outputEditorUsed&&layout.outputsOpen} onOutputsOpen={outputsOpen=>{setOutputEditorUsed(true);setLayout(v=>({...v,outputsOpen}));}}
    result={browserResult} outputs={browserOutputs} frozenSpecs={browserFrozen}
    onLiveSpecs={()=>{setSpecSnapshotId(null);setPinnedRun(null);setFollowLatest(true);setTemporaryOutputs(null);}}
    configurationMismatch={!browserFrozen&&configurationMismatch} onOutputs={setBrowserOutputs}
    nodes={browserResult?.nodes??compiled.nodes} mosPaths={browserResult?.mosOperatingPoints.map(m=>m.path)??compiled.mosDevices.map(m=>m.path)}
    onMos={(path,jump)=>{if(jump&&!browserStale){locateDevice(path.split('/')[0]);setMosPath(path);openPane('editor');resultWindow.focusMain();}}}
    sources={browserResult?.branchCurrents?.sources??graph.devices.filter(d=>d.kind==='V').map(d=>d.id)}
    probeNode={browserProbe}
    onProbe={(node,negative,jump)=>{if(!browserStale){probeFromOutput(node,negative,jump);if(jump){openPane('editor');resultWindow.focusMain();}}}}
    onLocateSource={id=>{if(!browserStale){locateDevice(id);openPane('editor');resultWindow.focusMain();}}}
    reference={referenceRun?.result} referenceLabel={referenceRun?.label} history={runs} stale={browserStale}/>
   {batchesVisited&&<div hidden={resultView!=='batches'}><Suspense fallback={<p>载入批次结果…</p>}><ResultBatchBrowser active={resultView==='batches'&&resultWindow.mode!=='closed'} cellId={work.project?.active??null} onSettings={()=>{openPane('simulation');resultWindow.focusMain();}} onRun={(run,selection)=>{savedHistory.record(run);inspectBrowserRun(run);if(selection){setBrowserLocation({...selection,at:run.result?.at??run.at,id:crypto.randomUUID()});showResultView(selection.calculationId?'calculator':'plot');setVisited(v=>({...v,calculator:!!selection.calculationId||v.calculator}));}}}/></Suspense></div>}
   {resultView==='logs'&&<section className="rb-raw" aria-label="结果网表与日志">
    {browserFailure?<FailureEvidence run={diagnosticRun}/>:browserResult&&<details open><summary>本次原始网表 · {browserResult.analysis.kind.toUpperCase()}</summary><pre tabIndex={0}>{browserResult.netlist}</pre></details>}
    <SpiceLog key={diagnosticRun?.id??browserResult?.at} lesson={diagnosticRun?'attempt-'+diagnosticRun.id:'workbench-results'} provenance={browserFailure?diagnosticRun?.provenance:browserResult?.provenance} log={browserFailure?(diagnosticRun?diagnosticRun.log??null:log):browserResult?.log??null} at={browserFailure?diagnosticRun?.at??attemptAt:browserResult?.at??''} busy={busy&&!selectedBrowserRun} failed={!!browserFailure} stale={false}/>
   </section>}
  </ResultBrowser>,resultWindow.host)}
  </>}
  </div>
  {contextMenu&&<div className="wb-context-layer" onPointerDown={()=>setContextMenu(null)}><div className="wb-context-menu" ref={menu} role="menu" aria-label="原理图编辑菜单" style={{left:contextMenu.x,top:contextMenu.y}} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();setContextMenu(null);svg.current?.focus({preventScroll:true});}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const items=[...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],i=items.indexOf(document.activeElement as HTMLButtonElement);items[(i+(e.key==='ArrowDown'?1:items.length-1))%items.length]?.focus();}}}>{[{name:'复制所选',key:'C',action:duplicate,disabled:!selectionIds.length},{name:'镜像所选',key:'M',action:mirror,disabled:!selectionIds.length},{name:'旋转所选',key:'R',action:rotate,disabled:!selectionIds.length},{name:'删除所选',key:'Del',action:remove,disabled:!selected},{name:'撤销',key:'Ctrl Z',action:undo,disabled:!past.length},{name:'重做',key:'Ctrl Y',action:redo,disabled:!future.length},{name:'适配图纸',key:'F',action:()=>fit(),disabled:false}].map(item=><button role="menuitem" key={item.name} disabled={item.disabled} onClick={()=>{setContextMenu(null);item.action();svg.current?.focus({preventScroll:true});}}>{item.name}<kbd>{item.key}</kbd></button>)}</div></div>}
  {mosPath&&!libraryMode&&<MosOperatingPointWindow path={mosPath} result={result} stale={stale} busy={busy} failed={!!failure} onSelect={setMosPath} onClose={()=>{setMosPath(null);svg.current?.focus({preventScroll:true});}}/>}
  {showProject&&<WorkbenchProject project={work.project} graph={graph} setup={testSetup} library={library} dirty={work.dirty} busy={busy||!savedHistory.loaded} onClose={()=>setShowProject(false)} onSave={saveProject} onExport={work.exportSnapshot} onReload={()=>{const cell=work.reload();openProjectCell(cell?.graph??legacyGraph);}}/>}
  <SubcircuitLibrary mode={libraryMode} graph={graph} projectCells={work.project?.cells} onSaveCopy={work.project?saveCellCopy:undefined} onPackage={work.project?packageProjectCell:undefined} instance={selectedDevice?.cell===inspectCell?selectedDevice:undefined} library={library} selected={selectionIds} inspect={inspectCell} onClose={() => setLibraryMode(null)} onSelection={setSelectionIds} onLibrary={updateLibrary} onGraph={next => { commit(next);setSelected(null);setSelectionIds([]);setProbe('');setView(initialView);fit(next); }} onPlace={chooseCell} onMessage={setMessage}/>


  {!frame&&pane==='plot'&&result&&result.analysis.kind!=='op'&&<details className="sch-panel wb-probe-plot" open={probePlotOpen} onToggle={e=>setProbePlotOpen(e.currentTarget.open)}><summary>快捷探针 · {resultNode}</summary><p>{isAc ? '显示绝对节点电压幅度 dBV 与相位；AC 源幅度为 1 V 时才可直接对应单输入电压增益 dB。相位范围 ±180°。' : '电压相对 GND；可点击曲线固定游标。'}</p>{waveSeries.length > 0 && <>{isAc ? <><Plot title="AC 节点电压幅度" series={[waveSeries[0]] as Series[]} xLabel="log₁₀ f / Hz" yLabel="幅度 / dBV"/><Plot title="AC 节点电压相位" series={[waveSeries[1]] as Series[]} xLabel="log₁₀ f / Hz" yLabel="相位 / °"/></> : <Plot title={`${result.analysis.kind.toUpperCase()} 节点电压`} series={waveSeries as Series[]} xLabel={result.analysis.kind === 'tran' ? '时间 / s' : `扫描 ${result.analysis.source}`} yLabel="电压 / V" formatX={v => v.toExponential(2)}/>}</>}</details>}
  {!frame&&pane==='raw'&&<><WorkbenchSramReadout samples={sramSamples} stale={stale}/><div className="sch-bottom" id="workbench-raw"><section className="sch-panel sch-results"><div className="sch-result-heading"><h2>快捷探针与原始结果</h2>{result && <span>{result.analysis.kind.toUpperCase()} · {result.originalPoints} 个原始点</span>}</div>{failure && <p className="sch-error" role="alert">{failure}</p>}{stale && <p className="sch-warning" role="status">电路已修改，以下是上次运行的快照结果；请重新运行。画布工作点标注已隐藏。</p>}<label>电压探针<select aria-label="电压探针" value={probe} onChange={e => setProbe(e.target.value)}><option value="">自动选择输出节点</option>{graph.devices.filter(d => d.kind !== 'GND').flatMap(d => localPins(d).map(p => <option key={`${d.id}:${p.pin}`} value={`${d.id}:${p.pin}`}>{d.id}.{p.pin.toUpperCase()} → {compiled.pinNodes[`${d.id}:${p.pin}`] || '?'}</option>))}</select></label>{result && <><p className="sch-net-description">结果节点 {resultNode}：{resultCircuit && resultNode && netDescriptions(resultNode, resultCircuit, result.snapshot)}</p>{result.analysis.kind!=='op'&&<button onClick={()=>{setProbePlotOpen(true);openPane('plot');requestAnimationFrame(()=>document.querySelector('.wb-probe-plot')?.scrollIntoView({block:'start'}));}}>在 Plot 查看探针波形</button>}<label className="sch-check"><input type="checkbox" checked={showOp} onChange={e => setShowOp(e.target.checked)}/>在画布标注 DC 工作点</label>{scSamples.length > 0 && <details className="sch-charge-check" open><summary>φ2 末的电荷转移测量 · 实际 MOS 仿真</summary><p>用实际时钟波形识别 φ1、φ2 的半摆幅下降沿，并各提前 50 ns 取样。以 φ1 末的 VIN−VCM 和本次 CS/CF 计算理想步进；相末步进误差为实际 Δ 减理想 Δ，包含有限增益和建立过程的影响。步进从第二个相末取样开始计算。</p><div className="sch-measure-scroll"><table><thead><tr><th>周期</th><th>t / µs</th><th>OUT / V</th><th>实际 Δ / mV</th><th>理想 Δ / mV</th><th>相末步进误差 / mV</th></tr></thead><tbody>{scSamples.slice(-16).map(s => <tr key={s.cycle}><td>{s.cycle}</td><td>{(s.time * 1e6).toFixed(2)}</td><td>{s.output.toFixed(5)}</td><td>{s.delta === null ? '—' : (s.delta * 1e3).toFixed(3)}</td><td>{(s.ideal * 1e3).toFixed(3)}</td><td>{s.stepError===null?'—':(s.stepError*1e3).toFixed(3)}</td></tr>)}</tbody></table></div></details>}
{!!result.mosOperatingPoints?.length&&<div className="sch-mos-links"><p>点击 MOS / 子电路 symbol 打开工作点浮窗，也可在此选择：</p>{result.mosOperatingPoints.map(d=><button key={d.path} onClick={()=>setMosPath(d.path)}>{d.path} · gm {formatMosValue(d.values.gm,'S')}</button>)}</div>}<div className="sch-op-table">{Object.entries(result.operatingPoint).map(([n, v]) => <button key={n} title={resultCircuit ? netDescriptions(n, resultCircuit, result.snapshot) : ''} onClick={() => { const terminal = Object.keys(resultCircuit!.pinNodes).find(k => resultCircuit!.pinNodes[k] === n); setProbe(terminal || ''); }}>{n}: {v.toPrecision(5)} V</button>)}</div><div className="button-row"><button onClick={() => download('schematic-waveform.csv', [result.columns.join(','), ...result.rows.map(r => r.join(','))].join('\n'), 'text/csv')}>导出完整 CSV</button><button onClick={() => download('schematic-simulated.cir', result.netlist, 'text/plain')}>{failure?'导出保留的成功网表':'导出本次网表'}</button></div><p>图中至多显示约 3501 点；CSV 保留本次引擎返回的全部点。{currentNet === '0' ? '当前探针为 GND，电压恒为 0；曲线自动显示非地节点。' : ''}</p></>}{!result && <p className="sch-empty">从 RC 示例开始：点击“运行 TRAN”，再点击 C1 上端引脚查看电容建立过程。</p>}{failure&&<FailureEvidence run={failedRun}/>}<SpiceLog provenance={attemptProvenance} lesson="schematic" log={log} at={attemptAt || result?.at || new Date().toISOString()} busy={busy} failed={!!failure} stale={stale}/></section>
   <section className="sch-panel"><h2>连接检查与网表</h2>{compiled.errors.length ? <ul className="sch-error">{compiled.errors.map(e => <li key={e}>{e}</li>)}</ul> : <p className="sch-pass">基础连接检查通过，可运行仿真。</p>}<p>检查覆盖未接引脚、地参考和完全孤立的网络。电容隔断的 DC 通路、理想源回路和偏置收敛仍由引擎诊断。</p>{compiled.warnings.map(w => <p key={w}>{w}</p>)}<details><summary>查看当前网表（自动生成）</summary><pre>{compiled.netlist || '修正参数后生成网表'}</pre><button disabled={!compiled.netlist} onClick={() => download('schematic-current.cir', compiled.netlist, 'text/plain')}>导出当前网表</button></details><details><summary>操作指南与模型范围</summary><p>拖动线段预览走线 · 拖动 J 移动分支 · 选中导线后可拖折点 · 中键平移 · 滚轮缩放 · 右键拖框放大 · W 连线 · L Label · 点击 Label 或导线锁定高亮 · Esc 解除 · R 旋转 · C 复制 · M 镜像 · 拖空白框选 · Shift 多选</p><ol><li>W 开始连线，点空白处指定折点，再点引脚完成；Shift 换转折方向，Backspace 回退，Esc 取消。</li><li>选择导线后拖动圆形折点或方形线段手柄。点击已有线可建立 T 分支。</li><li>L 放置 Label：填写名称，再点击导线或引脚；同名 Label 电气相连，0 / GND 为地。</li><li>分支可连接到同一引脚或 J 连接点。图形交叉不会自动连接。</li><li>选择器件设置 W/L、nf、m、阻容值、DC 偏置和 AC/TRAN 激励。</li><li>选择分析、设置范围，运行后点击引脚选择波形。</li></ol><p>首版采用长沟道 LEVEL=1 MOS 教学模型。支持平面电路和内置模型；支持自定义层次子电路；暂不提供 PDK 导入和版图功能。</p><a href="https://ngspice.sourceforge.io/docs/ngspice-manual.pdf" target="_blank" rel="noreferrer">ngspice 官方用户手册</a></details></section>
  </div></>}
 </div>;
}
