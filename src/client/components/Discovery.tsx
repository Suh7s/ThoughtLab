import { DeviceControls } from './DeviceTutor';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { evaluateExperimentAtTime, type ExperimentConfig, type ExperimentTrajectoryData } from '../../shared/index.js';
import { curveFromHash } from '../state/simulationLinks';
import { challenge, csv, download, languages, outcome, parseRun, series, shareLink, type Run } from '../state/discovery';
const Research=lazy(async()=>({default:(await import('./Research')).Research}));
const Measurements=lazy(async()=>({default:(await import('./Research')).Measurements}));

export { curveFromHash };
const SimulationLibrary=lazy(async()=>({default:(await import('./SimulationLibrary')).SimulationLibrary}));

export const tools = ['Challenge','Notebook','Share','Research','Measure','More labs','Tutor settings'] as const;
export type Tool = typeof tools[number];
export interface Entry {run: Run; note: string; result: string; time: string; explanation?: string}
export function entry(run:Run,note='',explanation?:string): Entry {
  return {run,note,result:outcome(evaluateExperimentAtTime(run.config,0)),time:new Date().toISOString(),explanation};
}
function Sheet({title,close,children}: {title:string,close:()=>void,children:ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el = ref.current!;
    el.showModal();
    return ()=> el.close();
  },[]);
  return <dialog ref={ref} className={title==='More labs'?'lab-sheet sim-sheet':'lab-sheet'} aria-label={title} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <article>
      <header><h2>{title==='More labs'?'Simulation library':title}</h2><button aria-label="Close" onClick={close}>×</button></header>
      {children}
    </article>
  </dialog>;
}
export function copy(text:string,report:(msg:string)=>void) {
  if(!navigator.clipboard){report('Select and copy the link below.');return;}
  void navigator.clipboard.writeText(text).then(()=>report('Link copied.')).catch(()=>report('Select and copy the link below.'));
}
function Share({run,load}: {run:Run,load:(r:Run)=>void}) {
  const [task,setTask] = useState(run.task);
  const [message,setMessage] = useState('');
  const link = shareLink({...run,task});
  return <>
    <h3>Share an experiment</h3>
    <p>Send the setup, original comparison and learning level. Your chat, measurements and notes stay private.</p>
    <label>Class assignment or question (optional)
      <textarea rows={3} value={task} maxLength={240} onChange={e=>{setTask(e.target.value);setMessage('');}} placeholder="Find the smallest angle that makes the block slide. Explain how you know."/>
    </label>
    <p>Anyone with the link can read the question and object names. Leave out personal information.</p>
    <div className="lab-row">
      <button className="hot" onClick={()=>copy(link,setMessage)}>Copy link</button>
      <button onClick={()=>download('experiment.json',JSON.stringify({...run,task},null,2),'application/json')}>Save JSON</button>
    </div>
    <p role="status">{message}</p>
    <input aria-label="Share link" value={link} readOnly onFocus={e=>e.target.select()}/>
    <hr/><label>Open a saved experiment
      <input type="file" accept=".json" onChange={async e=>{
        const file=e.target.files?.[0];
        if(!file)return;
        try{
          const result=file.size<=32000 && parseRun(await file.text());
          if(result){load(result);return;}
        }catch{ /* report a single safe message */ }
        setMessage('Choose a valid ThoughtLab experiment JSON file under 32 KB.');
      }}/>
    </label>
  </>;
}
export function Discovery({tool,close,open,run,trajectory,load,history,notes,save,forget,explanation,language,setLanguage,online,initialCurve}:{
  tool: Tool; close:()=>void; open:(tool:Tool)=>void;run: Run;trajectory: ExperimentTrajectoryData;
  load:(run: Run,play?:boolean,feedback?:string)=>void;
  history:Entry[];notes:Entry[];save:(item:Entry)=>void;forget:()=>void;explanation?:string;
  language:string;setLanguage:(s:string)=>void;online:boolean;initialCurve?:ReturnType<typeof curveFromHash>;
}) {
  const [note,setNote]=useState('');
  const [include,setInclude]=useState(false);
  const [hint,setHint]=useState(false);
  const [message,setMessage]=useState('');
  const q=challenge(run.config.familyId);
  const apply=(config:ExperimentConfig)=>load({...run,config},true);
  return <Sheet title={tool} close={close}>
    {tool==='More labs' && <Suspense fallback={<p role="status">Loading simulations…</p>}><SimulationLibrary initial={initialCurve} level={run.mode}/></Suspense>}
    {tool==='Share' && <Share run={run} load={load}/>}
    {tool==='Challenge' && <>
      <p>Predict first, then watch a fresh experiment. Your current setup stays in the notebook history.</p>
      <h3>{q.q}</h3>
      <div className="lab-row">{q.options.map((opt,i)=><button key={opt} onClick={()=>{
        const experiment={...run,original:q.before,config:q.after,task:''};
        const result=(i===q.correct?'You got it! ':'Try another prediction. ')+q.why;
        save(entry(experiment,q.q+'\nMy prediction — '+opt+'\n'+result));
        load(experiment,true,result);
      }}>{opt}</button>)}</div>
      <details><summary>Give me a hint</summary><p>{run.config.familyId==='inclined_plane'?'Compare the slope to the grip. Is tan(30°) greater than 0.50?':run.config.familyId==='comparative_free_fall'?'Both balls feel the same acceleration.':'On the Moon the downward pull is weaker.'}</p></details>
    </>}
    {tool==='Notebook' && <>
      <h3>{run.config.title}</h3>
      <p className="lab-result">{outcome(evaluateExperimentAtTime(run.config,0))}</p>
      <textarea value={note} maxLength={2000} rows={3} aria-label="Observation" placeholder="I thought… I observed… Next I’ll try…" onChange={e=>setNote(e.target.value)}/>
      {explanation && <label><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/> Include the tutor’s latest explanation for this run</label>}
      <div className="lab-row">
        <button className="hot" onClick={()=>{save(entry(run,note,include?explanation:undefined));setNote('');setMessage('Observation saved.');}}>Save observation</button>
        {!!notes.length && <button onClick={()=>download('notes.json',JSON.stringify(notes,null,2),'application/json')}>Export notes</button>}
        <button onClick={()=>open('Share')}>Share setup</button>
      </div>
      <p role="status">{message}</p>
      <p>Up to 50 observations in this browser. The last 30 changes stay in this tab until refresh.</p>
      {notes.length>0 && <><h3>Observations</h3>
        {notes.map((n,i)=><div key={i} className="lab-note">
          <button onClick={()=>load(n.run,true)}>Replay</button>
          <strong>{n.run.config.title}</strong>
          <p>{n.run.task}</p><p>{n.note}</p><p>{n.result}</p>{n.explanation && <p>Tutor · {n.explanation}</p>}
        </div>)}
        {hint?<button onClick={()=>{forget();setHint(false);setMessage('Saved observations cleared.');}}>Confirm clear saved observations</button>:<button onClick={()=>setHint(true)}>Clear observations</button>}</>}
      <hr/><h3>Session history</h3>
      {history.map((n,i)=><div key={i} className="lab-note">
        <button onClick={()=>load(n.run,true)}>Replay</button><strong>{n.run.config.title}</strong>
        <p>{n.note}</p><p>{n.result}</p>
      </div>)}
    </>}
    {tool==='Research' && <>
      <div className="lab-row">
        <button onClick={()=>download('trajectory.csv',csv(series(trajectory)),'text/csv')}>Trajectory CSV</button>
        <button onClick={()=>download('experiment.json',JSON.stringify(run,null,2),'application/json')}>Run JSON</button>
        <button onClick={()=>open('Measure')}>Compare measurements</button>
      </div>
      <hr/><Suspense fallback={<p role="status">Loading research tools…</p>}><Research run={run} trajectory={trajectory} apply={apply}/></Suspense>
    </>}
    {tool==='Measure' && <Suspense fallback={<p role="status">Loading measurement tools…</p>}><Measurements config={run.config}/></Suspense>}
    {tool==='Tutor settings' && <>
      {online?<><label>Gemini answer language<select value={language} onChange={e=>setLanguage(e.target.value)}>
        {languages.map(s=><option key={s}>{s}</option>)}
      </select></label>
      <p>Text and voice questions, recent context and experiment changes go to Gemini. Keep personal details out of questions and labels. Check answers against the measurements.</p></>:
      <><DeviceControls settings/><p>The offline guide answers common questions and controls experiments. Try “ramp 35 degrees”, “turn on air drag” or “how far does it travel?”</p></>}
      <p>Switch the level beside ThoughtLab to change the detail of explanations. No account or age is required.</p>
      <button onClick={()=>open('Challenge')}>Try a prediction</button>
    </>}
  </Sheet>;
}
