// Aircraft are pure data. Adding a plane = adding an entry here plus a glb in
// public/models. Numbers are game-tuned guesses (arcade feel), not real data.
//
// Axes: +X right, +Y up, -Z forward (glTF convention). Units: metres, kg, newtons, radians.

export const AIRCRAFT = {
  f16: {
    name: 'F-16C style fighter',
    note: 'Placeholder model built in Blender. Swap in the licensed model when available.',
    model: 'jet_f16style.glb',
    mass: 9500,
    thrust: 80000,        // full military power (N)
    abThrust: 128000,     // afterburner (N)
    wingArea: 28,
    clAlpha: 4.6,         // lift slope per radian
    cl0: 0.08,
    clMax: 1.55,
    stallAoA: 0.42,
    cd0: 0.021,
    induced: 0.11,
    gearDrag: 0.025,
    brakeDrag: 0.09,
    rates: { pitch: 1.5, roll: 4.2, yaw: 0.55 },  // max body rates at full authority (rad/s)
    authoritySpeed: 120,  // m/s where controls reach full authority
    response: 7,          // how fast body rates follow the stick (1/s)
    stability: { pitch: 1.4, yaw: 2.4 },
    maxG: 9,
    gearHeight: 2.05,     // wheels below origin
    bellyHeight: 0.9,
    rotateSpeed: 75,      // m/s, nose wheel lifts around here
    cockpit: [0, 0.62, -4.0],
    nozzle: [0, 0, 7.9],
    gun: [-0.6, 0.4, -3.5],
    hardpoints: [[4.95, 0, 2.6], [-4.95, 0, 2.6], [2.6, -0.4, 1.2], [-2.6, -0.4, 1.2]],
    missiles: 6,
    bombs: 4,
    gunRounds: 510,
    radius: 7,            // hit sphere
    chase: { distance: 24, height: 5 },
  },
};

export const MODELS = { missile: 'missile_ir.glb', tank: 'droptank.glb' };
