import { describe, expect, it } from 'vitest';
import { curves } from '../../src/shared/physics/curves.js';

describe('Graph experiments',()=>{
  it('keeps every plotted sample finite across parameter extremes',()=>{
    for(const c of curves){
      for(const p of [c.p[1],c.p[2],c.p[3]]){
        const values=Array.from({length:401},(_,i)=>c.value(c.x[1]+(c.x[2]-c.x[1])*i/400,p));
        expect(values.every(Number.isFinite),c.name).toBe(true);
      }
    }
  });
  const references:[string,number,number,number][]=[
    ['Pendulum',0,2,8], ['Damped spring',0,3,.2], ['Cart collision',1,1,0],
    ['Circular motion',3,2,4.5], ['Planetary orbit',4,1,8], ['Sound wave',.5,500,1],
    ['Interference',180,1,0],['Resonance',3,1,1/3],['Doppler effect',0,440,440],
    ['DC circuit',10,5,2],['Electric field',2,4,8.988],['Magnetic force',90,.5,1],
    ['Converging lens',40,20,40],['Concave mirror',30,10,15],['Refraction',90,2,30],
    ['Single slit',0,40,1],['Ideal gas',10,300,249.42],['Cooling',0,30,90],
    ['Entropy',1,2,0],['Photoelectric effect',400,2,1.0996],['Quantum well',.5,1,2],
    ['Time dilation',.6,10,12.5],['Derivatives',-2,2,-8],['Vector addition',90,1,Math.SQRT2],
    ['Differential equations',2,.5,Math.E],
  ];
  it.each(references)('%s matches a reference point',(name,x,p,expected)=>{
    expect(curves.find(c=>c.name===name)!.value(x,p)).toBeCloseTo(expected,6);
  });
});
