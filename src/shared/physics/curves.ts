// Independent one-variable investigations. The axes include display units where
// a convenient scaled input is converted into SI inside the model.
type Axis = readonly [label: string, min: number, max: number, initial: number, step: number];
export interface Curve {
  name: string;
  topic: string;
  question: string;
  x: Axis;
  p: Axis;
  y: string;
  equation: string;
  scope: string;
  value: (x:number,p:number)=>number;
  volume: 1|2|3;
}
const { PI, cos, sin, sqrt, exp, log, asin, hypot } = Math;
const rad = PI/180;
const time: Axis = ['Time (s)',0,10,1,.01];
const length: Axis = ['Length (m)',.25,4,1,.01];
const angle: Axis = ['Angle (°)',0,90,30,.1];
const mechanics = 'Mechanics', waves = 'Waves & sound', light = 'Optics', heat = 'Heat', electric = 'Electricity & magnetism', modern = 'Modern physics', math = 'Mathematics';

function model(topic:string, volume:1|2|3, name:string, question:string, x:Axis, p:Axis, y:string, equation:string, scope:string, value:Curve['value']):Curve {
  return {topic,volume,name,question,x,p,y,equation,scope,value};
}

export const curves: Curve[] = [
  model(mechanics,1,'Pendulum','Does a longer swing move more slowly?',time,length,'Angle (°)','θ = θ₀ cos(t√(g/L))','Small-angle approximation. Released from 8° without friction, g = 9.81 m/s².',(t,l)=>8*cos(t*sqrt(9.81/l))),
  model(mechanics,1,'Damped spring','How fast does the bouncing fade?',time,['Damping (N s/m)',0,5,1,.05],'Displacement (m)','x = x₀e⁻ᵇᵗ[cos(ωt) + b sin(ωt)/ω]','1 kg mass, 9 N/m spring, released from 0.2 m. With damping c, b = c/(2m) and ω = √(k/m − b²).',(t,c)=>{
    const b=c/2, w=sqrt(9-b*b);
    return .2*exp(-b*t)*(cos(w*t)+b*sin(w*t)/w);
  }),
  model(mechanics,1,'Cart collision','Can the first cart bounce backwards?',['Target mass (kg)',.1,6,2,.01],['Restitution',0,1,1,.01],'First cart velocity (m/s)','v₁ = u₁(m₁ − e m₂)/(m₁ + m₂)','1 kg cart arrives at 2 m/s. Stationary target, straight track, no external impulse.',(m,e)=>2*(1-e*m)/(1+m)),
  model(mechanics,1,'Circular motion','What happens if speed doubles?',['Speed (m/s)',0,20,5,.1],['Radius (m)',1,20,5,.1],'Inward acceleration (m/s²)','a = v²/r','Uniform speed in a circle. Acceleration points toward the centre.',(v,r)=>v*v/r),
  model('Astronomy',1,'Planetary orbit','How long is a year around another star?',['Orbit radius (AU)',.2,10,1,.01],['Star mass (solar masses)',.2,5,1,.01],'Period (Earth years)','T = 2π√(r³/GM)','Circular Newtonian orbit about one fixed star. Planet mass neglected. Solar units give approximately T² = r³/M.',(r,m)=>sqrt(r**3/m)),
  model(waves,1,'Sound wave','How many cycles fit into ten milliseconds?',['Time (ms)',0,10,1,.01],['Frequency (Hz)',100,1000,440,1],'Pressure change (Pa)','ΔP = A sin(2πft)','A pure tone of amplitude 1 Pa at one point. Time is converted to seconds.',(t,f)=>sin(2*PI*f*t/1000)),
  model(waves,1,'Interference','Can two waves cancel?',['Phase difference (°)',0,360,90,1],['Single wave amplitude (m)',.1,2,1,.1],'Combined amplitude (m)','Aₜ = 2A |cos(φ/2)|','Two coherent waves with equal amplitudes and frequencies at one point.',(a,p)=>2*p*Math.abs(cos(a*rad/2))),
  model(waves,1,'Resonance','Where is the response strongest?',['Drive frequency (rad/s)',0,6,3,.01],['Damping (N s/m)',.2,3,.5,.05],'Amplitude (m)','A = F₀/√((k − mω²)² + (cω)²)','Steady sinusoidal drive of 1 N, 1 kg mass and 9 N/m spring.',(w,c)=>1/hypot(9-w*w,c*w)),
  model(waves,1,'Doppler effect','Why does an approaching siren sound higher?',['Approach speed (m/s)',-100,100,20,1],['Source frequency (Hz)',100,1000,440,1],'Heard frequency (Hz)','f′ = f v/(v − u)','Stationary listener in still air. Sound speed 343 m/s. Negative speed means moving away.',(u,f)=>f*343/(343-u)),
  model(electric,2,'DC circuit','What doubles the current?',['Voltage (V)',0,24,9,.1],['Resistance (Ω)',1,100,10,1],'Current (A)','I = V/R','Ideal voltage source and one ohmic resistor at fixed temperature.',(v,r)=>v/r),
  model(electric,2,'Electric field','How quickly does a charge lose its influence with distance?',['Distance (m)',.2,5,1,.01],['Charge (nC)',-10,10,1,.1],'Radial field (N/C)','Eᵣ = kq/r²','Point charge in vacuum. Positive values point outward. k ≈ 8.988 × 10⁹ N m²/C².',(r,q)=>8.988*q/(r*r)),
  model(electric,2,'Magnetic force','When does the wire feel the strongest force?',angle,['Field (T)',0,2,.5,.01],'Force (N)','F = ILB sin θ','Straight 1 m wire carrying 2 A. Angle between current and uniform field.',(a,b)=>2*b*sin(a*rad)),
  ...['Converging lens','Concave mirror'].map(name=>model(light,3,name,'Where is the sharp image?',['Object distance (cm)',21,100,40,.1],['Focal length (cm)',2,20,10,.1],'Image distance (cm)','1/f = 1/dₒ + 1/dᵢ','Paraxial approximation. Real object beyond the focal point. Distances measured from the optical element.',(d,f)=>d*f/(d-f))),
  model(light,3,'Refraction','How does a ray bend as it enters glass?',angle,['Refractive index',1,2.5,1.5,.01],'Refracted angle (°)','sin θ₁ = n sin θ₂','Incident index 1. Angles measured from the surface normal.',(a,n)=>asin(sin(a*rad)/n)/rad),
  model(light,3,'Single slit','How wide is the bright centre?',['Angle (°)',-4,4,0,.01],['Width (μm)',10,100,30,1],'Relative intensity','I/I₀ = (sin β/β)²','Far field, 550 nm light. β = πa sin θ/λ. The central limit is 1.',(a,w)=>{
    const b=PI*w*sin(a*rad)/.55;return b===0?1:(sin(b)/b)**2;
  }),
  model(heat,2,'Ideal gas','What happens when the container shrinks?',['Volume (L)',1,50,24,.1],['Temperature (K)',100,600,300,1],'Pressure (kPa)','P = nRT/V','One mole of ideal gas. R ≈ 8.314 J/(mol K). One kPa L equals one joule.',(v,t)=>8.314*t/v),
  model(heat,2,'Cooling','Why does hot tea cool faster at first?',['Time (min)',0,30,5,.1],['Room temperature (°C)',0,40,20,1],'Temperature (°C)','T = Tₐ + (T₀ − Tₐ)e⁻ᵏᵗ','Uniform temperature, constant room conditions. T₀ = 90 °C and k = 0.1 per minute.',(t,a)=>a+(90-a)*exp(-.1*t)),
  model(heat,2,'Entropy','What changes during isothermal expansion?',['Final / initial volume',.2,5,2,.01],['Amount (mol)',.1,5,1,.1],'Entropy change (J/K)','ΔS = nR ln(V₂/V₁)','Ideal gas at constant temperature. R ≈ 8.314 J/(mol K).',(r,n)=>n*8.314*log(r)),
  model(modern,3,'Photoelectric effect','Which colours can free electrons?',['Wavelength (nm)',150,800,400,1],['Work function (eV)',1,6,2,.01],'Maximum kinetic energy (eV)','Kₘₐₓ = hc/λ − φ','Single photons, hc ≈ 1239.84 eV nm. The zero plateau below threshold means no emission.',(l,p)=>Math.max(0,1239.84/l-p)),
  model(modern,3,'Quantum well','Where is a particle likely to be?',['Position (nm)',0,1,.5,.001],['Energy level n',1,8,1,1],'Probability density (nm⁻¹)','|ψ|² = (2/L) sin²(nπx/L)','Stationary state of a one-dimensional infinite well of width 1 nm. Integrate density over an interval for probability.',(x,n)=>2*sin(n*PI*x)**2),
  model(modern,3,'Time dilation','How much time passes for a moving clock?',['Speed / light speed',0,.99,.8,.001],['Proper time (s)',1,60,10,1],'Lab time (s)','Δt = Δτ/√(1 − v²/c²)','Inertial motion in flat spacetime. Proper time is measured by the moving clock.',(v,t)=>t/sqrt(1-v*v)),
  model(math,1,'Derivatives','How steep is a parabola here?',['Position x',-5,5,1,.05],['Coefficient a',-3,3,1,.1],'Slope','d(ax²)/dx = 2ax','The graph shows the derivative of a quadratic function.',(x,a)=>2*a*x),
  model(math,1,'Vector addition','When do arrows cancel?',['Angle between vectors (°)',0,180,90,1],['Second length (m)',.1,3,1,.1],'Resultant length (m)','|a + b| = √(a² + b² + 2ab cos θ)','First length 1 m. Two displacements in a plane.',(a,b)=>hypot(1+b*cos(a*rad),b*sin(a*rad))),
  model(math,1,'Differential equations','What does a constant fractional growth rate do?',time,['Rate (s⁻¹)',-.5,.5,.2,.01],'y(t)','dy/dt = ky  →  y = y₀eᵏᵗ','Initial value 1. Continuous, constant rate with no saturation.',(t,k)=>exp(t*k)),
];
