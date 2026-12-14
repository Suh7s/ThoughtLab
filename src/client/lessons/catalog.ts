import { launch, drop, ramp, scene, type Model } from './models';

export const chapters = [
  'Motion & forces',
  'Waves & sound',
  'Light & optics',
  'Electricity & heat',
  'Modern physics',
  'Math in motion',
] as const;
export type Chapter = (typeof chapters)[number];

export interface Lesson {
  id: string;
  chapter: Chapter;
  title: string;
  model: Model;
  from: number;
  to: number;
  question: string;
  // Choices are in order of decreasing, equal, increasing measured value.
  choices: readonly [string, string, string];
  why: string;
  goal: string;
  target: number;
  tolerance: number;
  hint: string;
  takeaway: string;
}

const amount = ['It decreases', 'It stays the same', 'It increases'] as const;
const motion = chapters[0],
  sound = chapters[1],
  light = chapters[2],
  heat = chapters[3],
  modern = chapters[4],
  math = chapters[5];

export const lessons: readonly Lesson[] = [
  {
    id: 'two-throws',
    chapter: motion,
    title: 'Two throws, one landing?',
    model: launch,
    from: 30,
    to: 60,
    question: 'Throw a ball at 20 m/s. If you change the angle from 30° to 60°, where will it land?',
    choices: ['Closer', 'At the same spot', 'Farther away'],
    why: 'The steep throw stays up longer but moves sideways more slowly. Those effects balance exactly on level ground without air drag.',
    goal: 'Land the ball on the 30 m target.',
    target: 30,
    tolerance: 0.5,
    hint: '45° gives the longest throw. Try an angle below 30° or above 60°.',
    takeaway:
      'Swap your angle for 90° minus that angle. You get the same range with a different flight time.',
  },
  {
    id: 'falling-through-air',
    chapter: motion,
    title: 'The race through air',
    model: drop,
    from: 5,
    to: 0.2,
    question:
      'Drop two balls of the same size from 25 m in air. A has a mass of 5 kg and B is only 0.2 kg. Which lands first?',
    choices: ['B, the lighter ball', 'They tie', 'A, the heavier ball'],
    why: 'At the same speed, the air pushes on each ball equally. That push slows the lighter ball more. In a vacuum they would tie.',
    goal: 'Make ball B take 2.50 s to land.',
    target: 2.5,
    tolerance: 0.02,
    hint: 'Try masses below 1 kg. More mass means less slowing from drag.',
    takeaway:
      'In the full lab, switch to Vacuum and release the same pair again. The air was the difference.',
  },
  {
    id: 'first-slip',
    chapter: motion,
    title: 'A block on the brink',
    model: ramp,
    from: 20,
    to: 30,
    question: 'A block stays put at 20°. You tilt the ramp to 30° and release it from rest. What does it do?',
    choices: ['It slides at a steady speed', 'It stays put', 'It speeds up downhill'],
    why: 'The downhill pull grows as the ramp gets steeper. At 30° it beats the maximum grip of this surface. Sliding friction then resists the motion.',
    goal: 'Find the smallest whole angle that makes the block slide.',
    target: 0,
    tolerance: 0,
    hint: 'Look between 20° and 30°. At the first angle that works, one degree less must hold.',
    takeaway:
      'The threshold is arctan(0.50), about 26.57°. Static friction sets the threshold. Kinetic friction controls the acceleration after release.',
  },
  {
    id: 'cart-swap',
    chapter: motion,
    title: 'The perfect handoff',
    model: scene('Cart collision', 'x', 'Cart A after contact', 'm/s', { max: 4, step: 0.05 }),
    from: 1,
    to: 2,
    question:
      'Cart A has a mass of 1 kg. It stops after hitting an identical stationary cart. If cart B is twice as heavy, which way does A go after the hit?',
    choices: ['Backwards', 'It still stops', 'Forwards'],
    why: 'In a perfectly elastic collision, both momentum and kinetic energy are conserved. A heavier target sends the incoming cart back.',
    goal: 'Pass all of A’s motion to B. Bring A to rest after contact.',
    target: 0,
    tolerance: 0.01,
    hint: 'The two carts need equal masses. Watch the arrows right after they meet.',
    takeaway: 'Equal masses exchange velocities in this model. Try lowering restitution to see what changes.',
  },
  {
    id: 'turning-fast',
    chapter: motion,
    title: 'The tighter turn',
    model: scene('Circular motion', 'x', 'Inward acceleration', 'm/s²', { max: 15, step: 0.1, end: 4 }),
    from: 5,
    to: 10,
    question:
      'A ball circles a track of radius 5 m. Double its speed. How does the acceleration toward the centre change?',
    choices: ['It gets smaller', 'It stays the same', 'It gets larger'],
    why: 'Velocity includes direction. A faster ball has a bigger velocity to turn and less time to turn it. Doubling speed needs four times the acceleration.',
    goal: 'Reach an inward acceleration of 12.8 m/s².',
    target: 12.8,
    tolerance: 0.1,
    hint: 'Square the speed and divide by 5. Try a speed between 7 and 9 m/s.',
    takeaway:
      'The inward arrow turns the velocity. It can change the direction even when speed stays constant.',
  },
  {
    id: 'another-year',
    chapter: motion,
    title: 'A year on another world',
    model: scene('Planetary orbit', 'x', 'One orbit', 'yr', { max: 4, end: 4 }),
    from: 1,
    to: 4,
    question:
      'Move a planet from 1 to 4 Earth–Sun distances around the same star. What happens to the length of its year?',
    choices: ['Shorter', 'No change', 'Longer'],
    why: 'The orbit is longer and the planet moves more slowly. Four times the radius makes a year eight times as long.',
    goal: 'Find a circular orbit that lasts two Earth years.',
    target: 2,
    tolerance: 0.03,
    hint: 'Try between 1 and 2 AU. With this star, the radius cubed equals the period squared in Earth units.',
    takeaway:
      'A year depends on the radius and on the star’s mass. Hold the distance fixed and try a more massive star.',
  },
  {
    id: 'swing-time',
    chapter: sound,
    title: 'Build a three-second swing',
    model: scene('Pendulum', 'p', 'One full swing', 's', {
      output: (f) => f.reading[1],
      equation: 'T = 2π √(L / g)',
      end: 4,
    }),
    from: 1,
    to: 4,
    question:
      'A pendulum swings out and back. If you make the string four times as long, what happens to the time for one full swing?',
    choices: ['Less time', 'The same time', 'More time'],
    why: 'For small swings the period grows with the square root of length. A string four times as long takes twice as long to swing back.',
    goal: 'Tune the pendulum to one full swing every 3 seconds.',
    target: 3,
    tolerance: 0.02,
    hint: 'For a period 1.5 times as long, try a string 1.5 × 1.5 times as long.',
    takeaway:
      'Length is a way to tune a pendulum clock. The mass of the bob drops out of the small-angle equation.',
  },
  {
    id: 'soft-landing',
    chapter: sound,
    title: 'Tame a bouncing spring',
    model: scene('Damped spring', 'p', 'Distance at 1 s', 'm', {
      end: 1,
      output: (f) => Math.abs(f.live),
      max: 3,
    }),
    from: 0,
    to: 2,
    question:
      'Pull a spring 20 cm and let go. With stronger damping, how far from the centre is the block one second later in these two trials?',
    choices: ['Closer to the centre', 'Just as far', 'Farther away'],
    why: 'The damper takes energy out as the block moves. At this instant the damped block is closer to the centre. Damping also shifts the timing of the swing.',
    goal: 'Be 0.10 m from the centre exactly 1 second after release.',
    target: 0.1,
    tolerance: 0.004,
    hint: 'Compare damping values 1 and 2. Watch the distance at the end of the one-second clip.',
    takeaway:
      'Distance is the magnitude of displacement. The negative side of the track still counts as a positive distance.',
  },
  {
    id: 'count-the-beats',
    chapter: sound,
    title: 'Count the vibrations',
    model: scene('Sound wave', 'p', 'Cycles in 10 ms', 'cycles', {
      output: (f) => f.reading[1],
      step: 10,
      equation: 'Cycles = f × t',
    }),
    from: 200,
    to: 400,
    question:
      'Listen with a pressure sensor for 10 milliseconds. At 400 Hz, how many cycles pass it compared with 200 Hz?',
    choices: ['Fewer', 'The same number', 'More'],
    why: 'Hertz counts cycles each second. Doubling frequency fits twice as many cycles into the same interval.',
    goal: 'Fit exactly seven cycles into 10 milliseconds.',
    target: 7,
    tolerance: 0,
    hint: '10 milliseconds is one hundredth of a second. Multiply the number of cycles by 100 to get hertz.',
    takeaway: 'Each dot vibrates around one place. The disturbance travels through the chain of dots.',
  },
  {
    id: 'silence',
    chapter: sound,
    title: 'Make two waves disappear',
    model: scene('Interference', 'x', 'Combined amplitude', 'm', { step: 1, end: 2 }),
    from: 0,
    to: 90,
    question:
      'Start two equal waves together. Delay one by a quarter of a cycle. What happens to the size of their sum?',
    choices: ['It shrinks', 'It stays the same', 'It grows'],
    why: 'The crests no longer arrive together. Sometimes one wave is pushing up as the other pushes down, so the sum is smaller.',
    goal: 'Cancel the two waves completely.',
    target: 0,
    tolerance: 0,
    hint: 'A crest must meet a trough every time. A full cycle is 360°.',
    takeaway:
      'At 180° the waves cancel at this point. Each wave is still there, even when their sum is zero.',
  },
  {
    id: 'resonance',
    chapter: sound,
    title: 'Find the rhythm',
    model: scene('Resonance', 'x', 'Amplitude', 'm', { step: 0.05, end: 5 }),
    from: 1,
    to: 3,
    question:
      'Keep the push just as strong. Change its rhythm from 1 to 3 rad/s. What happens to the swing of the spring?',
    choices: ['It gets smaller', 'It stays the same', 'It gets bigger'],
    why: 'Near the spring’s natural rhythm each push can add energy at the right time. Friction limits how large the motion gets.',
    goal: 'Find a frequency on the low side of the peak that produces a 0.40 m swing.',
    target: 0.4,
    tolerance: 0.025,
    hint: 'Try a little below 3 rad/s. Move toward 3 if the swing is too small.',
    takeaway: 'Near resonance, small changes in the driving frequency can cause large changes in motion.',
  },
  {
    id: 'passing-siren',
    chapter: sound,
    title: 'A passing siren',
    model: scene('Doppler effect', 'x', 'Heard frequency', 'Hz', { step: 1 }),
    from: 0,
    to: 60,
    question: 'A 440 Hz siren starts moving toward you. How does the pitch you hear change?',
    choices: ['Lower', 'Unchanged', 'Higher'],
    why: 'The source sends each new crest from a closer point. More crests reach you each second, so the frequency is higher.',
    goal: 'Make the 440 Hz siren sound like 400 Hz.',
    target: 400,
    tolerance: 1,
    hint: 'Use a negative speed. The source must move away from the listener.',
    takeaway:
      'Changing the motion of the source changes what you hear, even when the siren emits the same note.',
  },
  {
    id: 'bend-light',
    chapter: light,
    title: 'Bend a beam of light',
    model: scene('Refraction', 'p', 'Refracted angle', '°', { fixed: { x: 45 } }),
    from: 1,
    to: 1.5,
    question:
      'A light ray arrives at 45° from the normal, the line perpendicular to the surface. Increase the second material’s refractive index from 1 to 1.5. What happens to the angle inside?',
    choices: ['Smaller', 'No change', 'Larger'],
    why: 'Light travels more slowly in the higher-index material. The ray bends toward the normal, making its angle with that line smaller.',
    goal: 'Bend the ray to 20° from the normal.',
    target: 20,
    tolerance: 0.15,
    hint: 'Raise the index a little above 2. Measure the angle from the dashed vertical line.',
    takeaway:
      'The two angles obey Snell’s law. It is the sines of the angles that scale with refractive index.',
  },
  {
    id: 'camera',
    chapter: light,
    title: 'Focus a camera',
    model: scene('Converging lens', 'x', 'Image distance', 'cm', { max: 65, step: 0.5 }),
    from: 40,
    to: 25,
    question:
      'Move an object closer to a lens with a 10 cm focal length, from 40 cm to 25 cm. Where does the sharp image move?',
    choices: ['Closer to the lens', 'It stays put', 'Farther from the lens'],
    why: 'Rays from a closer object spread out more before they reach the lens. After bending, they meet farther away.',
    goal: 'Focus the image on a screen 15 cm behind the lens.',
    target: 15,
    tolerance: 0.08,
    hint: 'Try moving the object between 25 cm and 40 cm. Read distances on the ruler, since the drawing scales to fit.',
    takeaway: 'The image is real and inverted. You can catch it on a screen where the rays cross.',
  },
  {
    id: 'mirror',
    chapter: light,
    title: 'A reflection to scale',
    model: scene('Concave mirror', 'p', 'Image size ratio', '×', {
      fixed: { x: 30 },
      output: (f) => Math.abs(f.reading[1]),
      equation: '|M| = dᵢ / dₒ = f / (dₒ − f)',
    }),
    from: 5,
    to: 10,
    question:
      'Keep an object 30 cm from a concave mirror. If the focal length goes from 5 to 10 cm, how does the image size change?',
    choices: ['Smaller', 'The same', 'Larger'],
    why: 'The reflected rays meet farther from the mirror. With the object fixed, the larger image distance makes the image taller.',
    goal: 'Make the inverted image just as tall as the object.',
    target: 1,
    tolerance: 0.005,
    hint: 'Try putting the object two focal lengths from the mirror.',
    takeaway:
      'At twice the focal length the image returns to the same distance and has the same size. Its orientation has flipped.',
  },
  {
    id: 'diffraction',
    chapter: light,
    title: 'Light through a tiny gap',
    model: scene('Single slit', 'p', 'First dark angle', '°', {
      output: (f) => f.reading[1],
      step: 1,
      equation: 'sin θ₁ = λ / a',
    }),
    from: 30,
    to: 60,
    question:
      'Double the slit width. What happens to the angle between the bright centre and the first dark line?',
    choices: ['It gets smaller', 'It stays the same', 'It gets larger'],
    why: 'Waves from different parts of the opening can cancel. A wider opening gives the path difference needed for cancellation at a smaller angle.',
    goal: 'Put the first dark line at 1.5°.',
    target: 1.5,
    tolerance: 0.035,
    hint: 'A narrower opening spreads the light more. Try a width near 20 μm.',
    takeaway:
      'The central bright band stretches from the first dark line on one side to the first dark line on the other.',
  },
  {
    id: 'circuit',
    chapter: heat,
    title: 'Light up a circuit',
    model: scene('DC circuit', 'x', 'Current', 'A', { step: 0.1, end: 3 }),
    from: 5,
    to: 10,
    question: 'Keep the resistance at 10 Ω and double the voltage. What happens to the current?',
    choices: amount,
    why: 'A greater voltage drives more charge through the same resistance each second. Doubling voltage doubles current in this model.',
    goal: 'Get 1.5 amperes to flow through the resistor.',
    target: 1.5,
    tolerance: 0.005,
    hint: 'Multiply your target current by 10 Ω to find the voltage.',
    takeaway:
      'One ampere means one coulomb of charge passes a point each second. The dots show the direction of conventional current.',
  },
  {
    id: 'field',
    chapter: heat,
    title: 'How far does charge reach?',
    model: scene('Electric field', 'x', 'Field at release', 'N/C', { step: 0.05 }),
    from: 1,
    to: 2,
    question:
      'Move the probe twice as far from a positive point charge. What happens to the field strength at release?',
    choices: amount,
    why: 'The same electric flux spreads over a larger sphere. Double the radius and the area grows by a factor of four, leaving a quarter of the field.',
    goal: 'Find a starting distance where the field is 1 N/C.',
    target: 1,
    tolerance: 0.02,
    hint: 'Use the field at the release point. Tripling distance divides field strength by nine.',
    takeaway:
      'The probe continues moving after release. The displayed release field belongs to its starting position.',
  },
  {
    id: 'magnetic-push',
    chapter: heat,
    title: 'A magnetic push',
    model: scene('Magnetic force', 'x', 'Force', 'N', { step: 1 }),
    from: 0,
    to: 90,
    question:
      'A wire carries current parallel to a magnetic field. Rotate the field until it is perpendicular. How does the magnetic force change?',
    choices: amount,
    why: 'Only the field component perpendicular to the wire contributes to this force. The effect is greatest at a right angle.',
    goal: 'Find the angle that produces half of the maximum force.',
    target: 0.5,
    tolerance: 0.005,
    hint: 'The force depends on the sine of the angle. Half the force takes less than half of 90°.',
    takeaway:
      'At 30° the perpendicular part is half the full field. Parallel current gives zero magnetic force.',
  },
  {
    id: 'compress',
    chapter: heat,
    title: 'Squeeze a gas',
    model: scene('Ideal gas', 'x', 'Pressure', 'kPa', { step: 0.1, end: 3 }),
    from: 24,
    to: 12,
    question:
      'Halve the volume of a gas while keeping temperature fixed at 300 K. How does its pressure change?',
    choices: amount,
    why: 'The particles have the same average kinetic energy in less space. More impacts per unit wall area per second raise the pressure.',
    goal: 'Adjust the volume to produce 100 kPa.',
    target: 100,
    tolerance: 0.5,
    hint: 'At 24 L the pressure is just over the target. Give the particles a little more room.',
    takeaway: 'At fixed temperature and amount of gas, pressure times volume stays constant.',
  },
  {
    id: 'cooling',
    chapter: heat,
    title: 'How fast does tea cool?',
    model: scene('Cooling', 'p', 'Temperature at 10 min', '°C', { end: 10 }),
    from: 20,
    to: 35,
    question:
      'Start with tea at 90°C. After ten minutes in a warmer room, how will its temperature compare with the first cup?',
    choices: ['Cooler', 'The same', 'Warmer'],
    why: 'A smaller gap between the tea and the room means slower cooling. The gap shrinks by the same fraction in each minute.',
    goal: 'Finish at 50°C after ten minutes.',
    target: 50,
    tolerance: 0.2,
    hint: 'A room at 20°C cools the tea too much. Raise the room temperature a few degrees.',
    takeaway: 'The drink approaches room temperature. It does not keep cooling at its initial rate.',
  },
  {
    id: 'entropy',
    chapter: heat,
    title: 'More room to move',
    model: scene('Entropy', 'x', 'Entropy change', 'J/K', { step: 0.05 }),
    from: 1,
    to: 3,
    question:
      'Let one mole of gas expand to three times its volume at constant temperature. What happens to its entropy?',
    choices: amount,
    why: 'More space gives the particles more possible arrangements. Entropy increases even though the temperature stays the same.',
    goal: 'Increase the entropy by 5.76 J/K.',
    target: 5.76,
    tolerance: 0.04,
    hint: 'Try a volume between one and three times the original. The logarithm of 2 is about 0.693.',
    takeaway:
      'Doubling the volume adds the same amount of entropy each time when the gas amount and temperature stay fixed.',
  },
  {
    id: 'photoelectric',
    chapter: modern,
    title: 'Free an electron',
    model: scene('Photoelectric effect', 'x', 'Maximum kinetic energy', 'eV', { step: 1 }),
    from: 600,
    to: 300,
    question:
      'Change the light from 600 nm to 300 nm. What happens to the energy of the fastest escaping electrons?',
    choices: amount,
    why: 'A photon with half the wavelength carries twice the energy. After the metal’s fixed escape cost, the remainder can become kinetic energy.',
    goal: 'Give the fastest electrons 1.5 eV of kinetic energy.',
    target: 1.5,
    tolerance: 0.02,
    hint: 'The escape cost is 2 eV. You need photons with 3.5 eV each. Try wavelengths between 300 and 400 nm.',
    takeaway: 'If a single photon cannot cover the escape cost, there is no emission in this model.',
  },
  {
    id: 'quantum',
    chapter: modern,
    title: 'A gap in probability',
    model: scene('Quantum well', 'x', 'Probability density', 'nm⁻¹', { fixed: { p: 2 }, step: 0.005 }),
    from: 0.25,
    to: 0.5,
    question:
      'Look at the second energy level in a 1 nm well. Move the probe from a quarter of the way across to the middle. How does the probability density change?',
    choices: amount,
    why: 'The middle is a node of this standing wave. The wave function vanishes there, so its squared magnitude also vanishes.',
    goal: 'Find a point with density 1 nm⁻¹.',
    target: 1,
    tolerance: 0.02,
    hint: 'Look midway between a bright peak and a dark node. There are several possible positions.',
    takeaway:
      'Density is not a probability by itself. The area under the density over an interval gives the probability of finding the particle there.',
  },
  {
    id: 'clocks',
    chapter: modern,
    title: 'Two clocks, one trip',
    model: scene('Time dilation', 'x', 'Elapsed lab time', 's', { step: 0.001 }),
    from: 0,
    to: 0.8,
    question:
      'The moving clock ticks off ten seconds. At 80% of light speed, how much time passes in the lab frame between those ticks?',
    choices: ['Less than 10 s', 'Exactly 10 s', 'More than 10 s'],
    why: 'The two ticks occur at the same place in the moving clock’s frame. The lab measures a longer time interval because the clock travels between ticks.',
    goal: 'Let the lab clock reach 20 s as the moving clock reaches 10 s.',
    target: 20,
    tolerance: 0.05,
    hint: 'Try a speed between 0.85 and 0.90 times the speed of light. The factor must equal two.',
    takeaway: 'The factor rises sharply near light speed. Both clocks run normally in their own rest frames.',
  },
  {
    id: 'vectors',
    chapter: math,
    title: 'Add two directions',
    model: scene('Vector addition', 'x', 'Resulting distance', 'm', { step: 1 }),
    from: 0,
    to: 90,
    question:
      'Walk one metre, turn 90° and walk another metre. Compared with walking straight, how far are you from the start?',
    choices: ['Closer', 'The same distance', 'Farther away'],
    why: 'You walk two metres either way. The straight line from start to finish is the diagonal of a square when you turn 90°.',
    goal: 'Finish exactly 1 m from the starting point after two 1 m steps.',
    target: 1,
    tolerance: 0.005,
    hint: 'Turn more than 90°. The two steps and the line home should form an equilateral triangle.',
    takeaway:
      'The angle between the two displacement arrows is 120°, even though the interior angle of the triangle is 60°.',
  },
  {
    id: 'slope',
    chapter: math,
    title: 'A slope at one point',
    model: scene('Derivatives', 'x', 'Tangent slope', '', { step: 0.05 }),
    from: -2,
    to: 2,
    question:
      'The parabola y = x² has equal heights at −2 and 2. How does the tangent slope change as you go from −2 to 2?',
    choices: amount,
    why: 'The left side falls as you move right, while the right side rises. Equal heights can have opposite slopes.',
    goal: 'Find a point where the tangent slope is −3.',
    target: -3,
    tolerance: 0.01,
    hint: 'Try the left half. Here the slope is twice the x coordinate.',
    takeaway:
      'The secant uses two points. As their separation approaches zero, its slope approaches the derivative.',
  },
  {
    id: 'growth',
    chapter: math,
    title: 'Grow by a fraction',
    model: scene('Differential equations', 'p', 'Amount after 5 s', '', { end: 5, step: 0.01 }),
    from: 0,
    to: 0.1,
    question:
      'Start with one unit. Change the continuous growth rate from zero to 0.1 per second. What happens to the amount after five seconds?',
    choices: amount,
    why: 'The rate of change is proportional to the amount already there. New growth contributes to the next instant of growth too.',
    goal: 'Double the amount in five seconds.',
    target: 2,
    tolerance: 0.025,
    hint: 'The rate must be close to ln(2) divided by 5. Try between 0.10 and 0.20 per second.',
    takeaway:
      'A constant fractional growth rate gives a constant doubling time, however much you start with.',
  },
];

export function findLesson(id: string) {
  return lessons.find((l) => l.id === id);
}
export function forModel(name: string) {
  return lessons.find((l) => l.model.name === name);
}
