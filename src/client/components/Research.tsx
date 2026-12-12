import { useEffect, useRef, useState } from 'react';
import { evaluateExperimentAtTime, type ExperimentConfig, type ExperimentTrajectoryData } from '../../shared/index.js';
import { compareData, csv, download, notebook, sweepBounds, sweepConfig, trial, type Run } from '../state/discovery';

export function Chart({ points, label, select, marker }: {marker?:{frac:number,current:number},points: number[], label: string, select?: (i:number)=>void}) {
  const low = Math.min(0,...points);
  const high = Math.max(0,...points);
  const x = (i:number) => 12 + i*476/Math.max(1,points.length-1);
  const y = (v:number) => 122 - 110*(v-low)/(high-low || 1);
  return <svg className="lab-chart" role="img" aria-label={label} viewBox="0 0 500 138" onClick={e=>{
    const box = e.currentTarget.getBoundingClientRect();
    select?.(Math.round(Math.max(0,Math.min(1,((e.clientX-box.left)*500/box.width-12)/476))*(points.length-1)));
  }}>
    <path stroke="#8491a6" d={'M12 10V122 M12 '+y(0)+'H488'} />
    <polyline fill="none" stroke="#8fbaff" strokeWidth="2" points={points.map((v,i)=> x(i)+','+y(v)).join(' ')} />
    {points.length < 60 && points.map((v,i)=><circle key={i} cx={x(i)} cy={y(v)} r="2.8" fill="#ffb590"/>)}
    {marker && <g transform={'translate('+(12+476*marker.frac)+' 0)'}>
      <path d="M0 10V122" stroke="#ffb590" strokeDasharray="3 3"/>
      <circle cy={y(marker.current)} r="5" fill="#ffb590" stroke="#1e2330" strokeWidth="1.5"/>
    </g>}
    <text x="16" y="12" fill="#abbad0" fontSize="10">{Number(high.toPrecision(3))}</text>
    <text x="16" y="135" fill="#abbad0" fontSize="10">{Number(low.toPrecision(3))}</text>
  </svg>;
}

export function Research({run, trajectory, apply}: {run: Run, trajectory: ExperimentTrajectoryData, apply:(config: ExperimentConfig)=>void}) {
  const c = run.config;
  const b = sweepBounds(c);
  const [count,setCount] = useState(101);
  const [rows,setRows] = useState<ReturnType<typeof trial>[]>([]);
  const [cursor,setCursor] = useState(0);
  const [progress,setProgress] = useState(0);
  const [error,setError] = useState('');
  const job = useRef(0);
  useEffect(()=>()=>window.cancelAnimationFrame(job.current),[]);
  function sweep() {
    const data: typeof rows = [];
    setProgress(1);
    setError('');
    const batch = () => {
      try {
        const start = performance.now();
        do {
          data.push(trial(c, b.min+(b.max-b.min)*data.length/(count-1)));
        } while(data.length<count && performance.now()-start<10);
        if(data.length < count) {
          setProgress(Math.max(1,Math.round(100*data.length/count)));
          job.current = requestAnimationFrame(batch);
        } else {
          setRows(data);
          setCursor(Math.floor(count/2));
          setProgress(0);
        }
      } catch { setProgress(0); setError('This range could not be computed. Try a different setup.'); }
    };
    job.current = requestAnimationFrame(batch);
  }
  const row = rows[cursor];
  const selectedInput=b.min+(b.max-b.min)*cursor/Math.max(1,rows.length-1);
  const m = evaluateExperimentAtTime(c,0);
  const key = c.familyId === 'projectile_motion' ? 'range_m' : c.familyId === 'inclined_plane' ? 'end_speed_m_s' : 'duration_s';
  const metric = key==='range_m'?'Horizontal range (m)': key==='duration_s'?'Time to ground (s)':'Final speed (m/s)';
  return <>
    <h3>Parameter sweep</h3>
    <p>{b.name} from {b.min} to {b.max} · {metric} for body 1. All other inputs fixed.</p>
    <div className="lab-row">
      <select aria-label="Trial count" value={count} disabled={!!progress} onChange={e=>{setCount(Number(e.target.value));setRows([]);}}>
        {[21,101,...(m.dragRegime==='vacuum'?[1000]:[])].map(n=><option key={n} value={n}>{n} trials</option>)}
      </select>
      <button className="hot" disabled={!!progress} onClick={sweep}>{progress ? progress+'%' : 'Run sweep'}</button>
      {!!rows.length && <button onClick={()=>download('trials.csv', csv(rows), 'text/csv')}>Trials CSV</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {row && <>
      <Chart points={rows.map(r=>r[key])} label={metric+' vs '+b.name} select={setCursor} marker={{frac:cursor/(rows.length-1),current:row[key]}}/>
      <input type="range" min={0} max={rows.length-1} value={cursor} aria-label="Inspect trial" onChange={e=>setCursor(+e.target.value)}/>
      <div className="lab-row"><span>{b.name} {selectedInput.toFixed(3)} → {metric} {row[key].toFixed(4)}</span>
        <button onClick={()=>apply(sweepConfig(c,selectedInput))}>Open trial</button></div>
    </>}
    <hr/><h3>Reproduce the run</h3>
    <p>{run.version} · SI · {c.familyId==='inclined_plane'?'Release from rest, constant friction':m.dragRegime==='vacuum'?'Constant gravity, analytical solution':'RK4 integration, quadratic drag'} · {trajectory.samples.length} time samples. Display precision does not establish measurement accuracy.</p>
    {m.assumptions.map(a=><p key={a.id}>{a.description}</p>)}
    <div className="lab-row">
      <button onClick={()=>download('analysis.ipynb',notebook(run,trajectory),'application/json')}>Jupyter notebook</button>
      <button onClick={()=>download('equations.tex',m.equations.map(e=>'\\['+e.latex+'\\]').join('\n'))}>LaTeX equations</button>
    </div>
    <details><summary>View model inputs</summary><pre>{JSON.stringify(c.params,null,2)}</pre></details>
  </>;
}

function VideoPoints({add}: {add:(line:string)=>void}) {
  const video = useRef<HTMLVideoElement>(null);
  const [src,setSrc] = useState('');
  const [base,setBase] = useState<number>();
  const [scale,setScale] = useState<number>();
  const [length,setLength] = useState(1);
  const [zero,setZero] = useState(0);
  const [failed,setFailed] = useState(false);
  useEffect(()=>()=>{if(src)URL.revokeObjectURL(src);},[src]);
  return <details><summary>Measure a local video</summary>
    <p>Use a fixed side view with a vertical reference in the plane of motion. The video stays on this device.</p>
    <input type="file" accept="video/*" aria-label="Select video" onChange={e=>{
      const file=e.target.files?.[0];
      if(file){setFailed(false);setBase(undefined);setScale(undefined);setZero(0);setSrc(URL.createObjectURL(file));}
    }}/>
    {src && <>
      <label>Known vertical distance (m)<input type="number" min="0.001" step="any" disabled={scale!==undefined} value={length} onChange={e=>setLength(+e.target.value)}/></label>
      <p>{failed?'This browser could not play the file. Try MP4 or WebM.':base===undefined?'Tap the line where y = 0.':scale===undefined?'Tap the known distance above that line.':'Seek to release, set time zero, then tap the centre of the object at each time.'}</p>
      <video src={src} muted playsInline ref={video} onError={()=>setFailed(true)} onClick={e=>{
        const v=e.currentTarget;
        if (!v.videoHeight) return;
        v.pause();
        const y=(e.clientY-v.getBoundingClientRect().top)/v.getBoundingClientRect().height;
        if(base===undefined)setBase(y);
        else if(scale===undefined){if(y<base-.005 && length>0)setScale(length/(base-y));}
        else add((v.currentTime-zero).toFixed(6)+','+((base-y)*scale).toFixed(6));
      }}/>
      <div className="lab-row">
        <button onClick={()=>{const v=video.current!; if(v.paused)void v.play().catch(()=>setFailed(true));else v.pause();}}>Play / pause</button>
        {[-.02,.02].map(d=><button key={d} onClick={()=>{const v=video.current!;v.pause();v.currentTime=Math.max(0,v.currentTime+d);}}>{d>0?'+':''}{d} s</button>)}
        <button onClick={()=>setZero(video.current!.currentTime)}>Set t = 0</button>
        <button onClick={()=>{setBase(undefined);setScale(undefined);}}>Recalibrate</button>
      </div>
    </>}
  </details>;
}

export function Measurements({config}: {config:ExperimentConfig}) {
  const [input,setInput]=useState('');
  const [body,setBody]=useState(0);
  const [sigma,setSigma]=useState(.01);
  const [error,setError]=useState('');
  const [data,setData]=useState<ReturnType<typeof compareData>>([]);
  function update(s:string) {setInput(s);setData([]);setError('');}
  const rms = Math.sqrt(data.reduce((sum,r)=>sum+r.residual_m**2,0)/data.length);
  return <>
    <h3>Test the model</h3>
    <p>Import sensor readings or mark a video. Each row needs elapsed seconds and world height in metres. Use the same origin as the stage.</p>
    <VideoPoints add={line=>update((input.trim()+'\n'+line).trim())}/>
    <input type="file" aria-label="Import measurements CSV" accept=".csv,.txt" onChange={async e=>{
      const f = e.target.files?.[0];
      if(!f)return;
      if(f.size>40000){setError('Choose a CSV smaller than 40 KB.');return;}
      try{update(await f.text());}catch{setError('Could not read this file.');}
    }}/>
    <textarea rows={5} maxLength={40000} aria-label="Observed time and height" placeholder={'time_s,y_m\n0,0\n0.5,5.84'} value={input} onChange={e=>update(e.target.value)}/>
    <div className="lab-row">
      <select aria-label="Compare body" value={body} onChange={e=>{setBody(+e.target.value);update(input);}}>
        {evaluateExperimentAtTime(config,0).objects.map((o,i)=><option key={i} value={i}>{o.label}</option>)}
      </select>
      <label>Height uncertainty σ (m)<input type="number" step="any" min="0" value={sigma} onChange={e=>setSigma(+e.target.value)}/></label>
      <button className="hot" disabled={!input.trim()} onClick={()=>{
        try {setData(compareData(config,input,body));setError('');}catch(e){setError((e as Error).message);}
      }}>Compare data</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!!data.length && <>
      <p role="status">{data.length} samples · RMSE {rms.toPrecision(4)} m {sigma>0 && ' · '+data.filter(r=>Math.abs(r.residual_m)<=sigma).length+' within ±σ'}</p>
      <Chart points={data.map(r=>r.residual_m)} label="Residual height by sample"/>
      <p>Measured minus predicted height (m) in input order. Assumes exact time and a common user-supplied height uncertainty.</p>
      <button onClick={()=>download('residuals.csv',csv(data),'text/csv')}>Residuals CSV</button>
    </>}
  </>;
}
