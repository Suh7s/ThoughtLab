import { useEffect, useRef, useState, type ReactNode } from 'react';
import { evaluateExperimentAtTime, type ExperimentConfig, type ExperimentTrajectoryData } from '../../shared/index.js';
import { curves } from '../../shared/physics/curves.js';
import { challenge, csv, download, languages, outcome, parseRun, series, shareLink, type Run } from '../state/discovery';
import { Chart, Measurements, Research } from './Research';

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
  return <dialog ref={ref} className="lab-sheet" aria-label={title} onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}}>
    <article>
      <header><h2>{title}</h2><button aria-label="Close" onClick={close}>×</button></header>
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
export function curveFromHash(hash:string) {
  if(!hash.startsWith('#curve=') || hash.length>150)return;
  const [index,x,p] = hash.slice(7).split(',').map(Number);
  const curve=curves[index!];
  if(curve && Number.isFinite(x) && Number.isFinite(p) && x!>=curve.x[1] && x!<=curve.x[2] && p!>=curve.p[1] && p!<=curve.p[2]
    && (curve.p[4]!==1 || Number.isInteger(p))) return {index:index!,x:x!,p:p!};
}
function Curves({initial}:{initial?:ReturnType<typeof curveFromHash>}) {
  const [index,setIndex]=useState(initial?.index ?? 0);
  const model=curves[index]!;
  const [x,setX]=useState(initial?.x ?? model.x[3]);
  const [p,setP]=useState(initial?.p ?? model.p[3]);
  const [message,setMessage]=useState('');
  const [play,setPlay]=useState(false);
  const points=Array.from({length:401},(_,i)=>model.x[1]+(model.x[2]-model.x[1])*i/400);
  const values=points.map(v=>model.value(v,p));
  const current=model.value(x,p);
  const frac=(x-model.x[1])/(model.x[2]-model.x[1]);
  useEffect(()=>{
    if(!play)return;
    const id=setInterval(()=>setX(old=>{
      const next=old+(model.x[2]-model.x[1])/400;
      return next>model.x[2]?model.x[1]:next;
    }),30);
    return ()=>clearInterval(id);
  },[play,model]);
  function choose(i:number){
    setIndex(i);setPlay(false);setX(curves[i]!.x[3]);setP(curves[i]!.p[3]);setMessage('');
  }
  return <>
    <div className="lab-row">
      <select aria-label="Graph experiment" value={index} onChange={e=>choose(+e.target.value)}>
        {[...new Set(curves.map(c=>c.topic))].map(topic=><optgroup key={topic} label={topic}>
          {curves.map((c,i)=>c.topic===topic && <option key={i} value={i}>{c.name}</option>)}
        </optgroup>)}
      </select>
      <button onClick={()=>choose((index+1)%curves.length)}>Next →</button>
    </div>
    <p>{model.topic} · Interactive graph {index+1} of {curves.length}</p>
    <h3>{model.question}</h3>
    <p className="curve-formula">{model.equation}</p>
    <div className="lab-row"><strong>{model.y}</strong><output>{Number(current.toPrecision(6))}</output></div>
    <Chart points={values} label={model.y+' vs '+model.x[0]} select={i=>{setPlay(false);setX(points[i]!);}} marker={{frac,current}}/>
    <div className="lab-row axis"><span>{model.x[1]}</span><span>{model.x[0]}</span><span>{model.x[2]}</span></div>
    {([model.x,model.p] as const).map((axis,i)=><label key={axis[0]}>{axis[0]} <output>{Number((i?p:x).toFixed(4))}</output>
      <input type="range" aria-label={axis[0]} min={axis[1]} max={axis[2]} step={axis[4]} value={i?p:x} onChange={e=>{
        setPlay(false);setMessage('');(i?setP:setX)(+e.target.value);
      }}/>
    </label>)}
    <div className="lab-row">
      <button className="hot" onClick={()=>setPlay(!play)}>{play?'Pause':'Trace curve'}</button>
      <button onClick={()=>choose(index)}>Reset</button>
      <button onClick={()=>{setPlay(false);copy(location.origin+location.pathname+'#curve='+[index,x,p].join(','),setMessage);}}>Copy link</button>
      <button onClick={()=>download('curve.csv',csv(points.map((v,i)=>({[model.x[0]]:v,[model.p[0]]:p,[model.y]:values[i]!}))),'text/csv')}>CSV</button>
    </div>
    <p role="status">{message}</p><p>{model.scope}</p>
    <a href={'https://openstax.org/books/university-physics-volume-'+model.volume+'/pages/preface'} target="_blank" rel="noreferrer">Further reading · OpenStax University Physics {model.volume} ↗</a>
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
    {tool==='More labs' && <Curves initial={initialCurve}/>}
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
      <hr/><Research run={run} trajectory={trajectory} apply={apply}/>
    </>}
    {tool==='Measure' && <Measurements config={run.config}/>}
    {tool==='Tutor settings' && <>
      {online?<><label>Gemini answer language<select value={language} onChange={e=>setLanguage(e.target.value)}>
        {languages.map(s=><option key={s}>{s}</option>)}
      </select></label>
      <p>Text and voice questions, recent context and experiment changes go to Gemini. Keep personal details out of questions and labels. Check answers against the measurements.</p></>:
      <p>Local edition · Gemini is offline. Use the quick experiments and built-in explanations. Your experiment runs in this browser.</p>}
      <p>Switch the level beside ThoughtLab to change the detail of explanations. No account or age is required.</p>
      <button onClick={()=>open('Challenge')}>Try a prediction</button>
    </>}
  </Sheet>;
}
