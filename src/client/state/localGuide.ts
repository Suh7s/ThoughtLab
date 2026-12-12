import { DEFAULT_FREE_FALL_CONFIG, DEFAULT_PROJECTILE_CONFIG, DEFAULT_RAMP_CONFIG, evaluateExperimentAtTime,
  type ExperimentConfig, type TutorResponse, type TutorScientificContext } from '../../shared/index.js';
import { EXPERIMENT_PRESETS, GRAVITY_PRESETS, STARTER_CURIOSITY_PROMPTS } from './presets';
import { describe, outcome, type Level } from './discovery';

// A small, explicit command vocabulary for the static edition. Never send data to an absent API.
export function localTurn(requestId:string, message:string, ctx:TutorScientificContext, level:Level, automatic:boolean):TutorResponse {
  const current=ctx.currentConfig;
  let next:ExperimentConfig=current;
  let explanation='';
  const q=message.toLowerCase().trim();
  const preset=GRAVITY_PRESETS.find(g=>new RegExp('\\b'+g.id+'\\b').test(q));
  const angle=/(\d+(?:\.\d+)?)\s*(?:°|degrees?)/.exec(q);
  if(!automatic) {
    if(message===STARTER_CURIOSITY_PROMPTS[0] || /30°.*60°/.test(q)) {
      next=EXPERIMENT_PRESETS[1]!.config;
      explanation='The steeper throw goes higher and stays up longer, but moves sideways more slowly. Both cover the same horizontal distance.';
    } else if(message===STARTER_CURIOSITY_PROMPTS[2] || /^(?:free fall|drop two spheres)$/.test(q)){
      const air=message===STARTER_CURIOSITY_PROMPTS[2];
      const base=DEFAULT_FREE_FALL_CONFIG;
      next=air ? {...base,title:'Drop from 35 m in air',params:{...base.params,dragRegime:'quadratic_air_drag',objects:base.params.objects.map(o=>({...o,y0M:35}))}}:base;
    } else if(message===STARTER_CURIOSITY_PROMPTS[4]) {
      const base=DEFAULT_PROJECTILE_CONFIG;
      next={...base,title:'Moon cliff launch',params:{...base.params,gravityMpS2:1.62,objects:base.params.objects.map(o=>({...o,y0M:15,launchSpeedMpS:25}))}};
    } else if(/apex/.test(q)) {
      next=DEFAULT_PROJECTILE_CONFIG;
      explanation='At the top, the ball has just stopped rising. Gravity is still pulling down at 9.81 m/s², so it starts to fall.';
    } else if(/terminal velocity/.test(q)) {
      explanation='During a steady vertical fall in air, drag balances weight at terminal velocity. In a vacuum there is no drag to balance gravity.';
    } else if(/critical|sliding begins|what sets the angle/.test(q)) {
      const s=current.familyId==='inclined_plane'?current.params.staticFrictionCoeff:.5;
      explanation='A block starts sliding above arctan(μₛ), about '+(Math.atan(s)*180/Math.PI).toFixed(2)+'° at μₛ = '+s+'.';
    } else if((/ramp|incline/.test(q) || current.familyId==='inclined_plane') && angle && +angle[1]!<=85 && !q.includes('-')) {
      const base=current.familyId==='inclined_plane'?current:DEFAULT_RAMP_CONFIG;
      next={...base,params:{...base.params,inclineAngleDeg:+angle[1]!}};
    } else if(/^(?:ramp|friction ramp)$/.test(q))next=DEFAULT_RAMP_CONFIG;
    else if(preset || /halv(?:e|ed)|half gravity/.test(q)){
      const gravityMpS2=preset?.valueMpS2 ?? current.params.gravityMpS2/2;
      if(gravityMpS2>=.1)next={...current,params:{...current.params,gravityMpS2}} as ExperimentConfig;
      else explanation='That would take gravity below the minimum of 0.1 m/s².';
    } else if(/mass cancels|mass.*double/.test(q)){
      explanation='In a vacuum the pull of gravity and the resistance to acceleration both grow with mass. The acceleration stays the same.';
    } else if(/^(show|explain|why|hint)[ ?.!]*$/.test(q))explanation=describe(current,evaluateExperimentAtTime(current,0),level);
    else explanation='The local guide recognises a few commands. Try “Moon”, “Mars”, “half gravity”, “free fall” or “ramp 35 degrees”. Try “open pendulum” or pick another simulation in More labs.';
  }
  const m=evaluateExperimentAtTime(next,0);
  const previous=automatic ? ctx.previousCommittedConfig : current;
  const before=previous && previous.familyId===next.familyId && previous!==next ? outcome(evaluateExperimentAtTime(previous,0)) : '';
  return {
    requestId,baseRevision:ctx.experimentRevision,authoritativeConfig:next,authoritativeMeasurements:m,
    action: next!==current?{type:'CREATE_EXPERIMENT',config:next,resetPlayback:true}:{type:'EXPLAIN'},
    explanation: [explanation || describe(next,m,level), ...(automatic||next!==current ?
      [before && 'Before · '+before,'Now · '+outcome(m)]:[])].filter(Boolean).join('\n\n'),
    simulationCoverage:'simulated',suggestedPrompts: next.familyId==='inclined_plane'?['Ramp 20 degrees','Ramp 35 degrees']:['Earth','Moon','Mars'],
  };
}
