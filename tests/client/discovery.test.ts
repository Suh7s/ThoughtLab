import { describe,expect,it } from 'vitest';
import { DEFAULT_PROJECTILE_CONFIG as launch, DEFAULT_FREE_FALL_CONFIG as fall, DEFAULT_RAMP_CONFIG as ramp, DEFAULT_VISUALIZATION_PREFERENCES, evaluateExperimentAtTime, generateExperimentTrajectory } from '../../src/shared/index.js';
import { challenge, compareData, csv, notebook, parseRun, series, sweepConfig, trial, VERSION, type Run } from '../../src/client/state/discovery';
import { createInitialLabState, labReducer } from '../../src/client/state/labReducer';
import { localTurn } from '../../src/client/state/localGuide';
import { STARTER_CURIOSITY_PROMPTS } from '../../src/client/state/presets';
import { curveFromHash } from '../../src/client/components/Discovery';

const run:Run={config:launch,original:launch,version:VERSION,mode:'Learn',task:'How far?'};
const trajectory=generateExperimentTrajectory(launch,160);
describe('Discovery workbench',()=>{
  it('round trips setup links, rejects malformed inputs, impossible friction and future versions',()=>{
    const hash='#lab='+encodeURIComponent(JSON.stringify(run));
    expect(parseRun(hash)).toEqual(run);
    expect(parseRun('#lab=%xy')).toBeUndefined();
    expect(parseRun(JSON.stringify({...run,version:'unknown'}))).toBeUndefined();
    expect(parseRun(JSON.stringify({...run,config:{...ramp,params:{...ramp.params,kineticFrictionCoeff:1}}}))).toBeUndefined();
    expect(parseRun(JSON.stringify({...run,original:ramp}))).toBeUndefined();
    expect(curveFromHash('#curve=0,1,2')).toEqual({index:0,x:1,p:2});
    expect(curveFromHash('#curve=0,NaN,2')).toBeUndefined();
    expect(curveFromHash('#curve=0,1,-2')).toBeUndefined();
  });
  it('restores a baseline and advances revision when replaying a saved run',()=>{
    const prior=createInitialLabState();
    const next=labReducer(prior,{type:'LOAD_RUN',config:sweepConfig(ramp,30),original:ramp,play:true});
    expect(next.originalConfig).toEqual(ramp);
    expect(next.isPlaying).toBe(true);
    expect(next.experimentRevision).toBe(prior.experimentRevision+1);
    expect(labReducer(next,{type:'LOAD_RUN',config:ramp,play:true}).isPlaying).toBe(false);
  });
  it('checks the winning predictions against the simulation',()=>{
    for(const c of [launch,fall,ramp]) {
      const q=challenge(c.familyId);
      const m=evaluateExperimentAtTime(q.after,0);
      const first=m.objectSummaries[0]!;
      const expected=c===launch ? first.horizontalRangeM>trajectory.objectSummaries[0]!.horizontalRangeM && 'Farther'
        : c===fall ? first.impactTimeSec===m.objectSummaries[1]!.impactTimeSec && 'Together' : m.totalDurationSec>0 && 'Slide';
      expect(q.options[q.correct]).toBe(expected);
    }
  });
  it('preserves SI samples and exports runnable data without injecting object names into Python or CSV',()=>{
    const data=series(trajectory);
    expect(csv(data).split('\n')).toHaveLength(trajectory.samples.length+1);
    expect(data[0]!.time_s).toBe(0);
    const nb=JSON.parse(notebook({...run,task:'untrusted'},trajectory));
    expect(nb.cells[1].source.join('')).not.toContain('untrusted');
    expect(nb.metadata.thoughtlab.version).toBe(VERSION);
    expect(nb.cells[1].source.join('')).toContain('plt.plot');
  });
  it('computes observed minus predicted residuals and rejects out-of-domain measurements',()=>{
    expect(compareData(fall,'time_s,y_m\n0,25.2\n1,20.095',0)[0]!.residual_m).toBeCloseTo(.2);
    expect(compareData(fall,'1,20.095',0)[0]!.residual_m).toBeCloseTo(0);
    for(const invalid of ['0,','time_s,y_m\n0,NaN','-1,1','3,4','1,2,3','Infinity,1']) expect(()=>compareData(fall,invalid,0)).toThrow();
  });
  it('checks sweeps against exact vacuum and threshold solutions',()=>{
    expect(trial(launch,45).range_m).toBeCloseTo(400/9.81);
    expect(trial(fall,2).duration_s).toBeCloseTo(5);
    expect(trial(ramp,26.56).slides).toBe(0);
    expect(trial(ramp,26.57).slides).toBe(1);
    expect(trial(ramp,30).duration_s).toBeCloseTo(2.68,2);
  });
  it('runs all quick experiments locally and leaves unknown requests alone',()=>{
    const turn=(q:string)=>localTurn('test',q,{currentConfig:launch,experimentRevision:1,simulationTimeSec:0,visualization:DEFAULT_VISUALIZATION_PREFERENCES},'Learn',false);
    const results=STARTER_CURIOSITY_PROMPTS.map(turn);
    expect(results[0]!.authoritativeMeasurements.objects).toHaveLength(2);
    expect(results[1]!.explanation).toContain('9.81');
    expect(results[2]!.authoritativeMeasurements.dragRegime).toBe('quadratic_air_drag');
    expect(results[3]!.authoritativeMeasurements.gravityMpS2).toBe(9.81/2);
    expect(results[4]!.authoritativeMeasurements.gravityMpS2).toBe(1.62);
    expect(turn('Mars').authoritativeMeasurements.gravityMpS2).toBe(3.72);
    expect(turn('ramp 30 degrees').authoritativeMeasurements.totalDurationSec).toBeCloseTo(2.68,2);
    expect(turn('unknown').action.type).toBe('EXPLAIN');
  });
});
