// Shared driving constants. Per-car numbers (mass, torque, gearing, grip) live in MODELS in car.js.
export const DRIVE = {
  rolling: 0.15,        // rolling resistance (m/s²)
  traction: 7.2,        // max drive accel before wheelspin (m/s²)
  engineBrake: 0.28,    // fraction of peak torque the engine drags with when off throttle
  handbrakeGrip: 0.18,  // lateral grip multiplier with the handbrake on
  handbrakeDecel: 8,    // m/s² the locked rear wheels take off the speed (enough to hold the car on the steepest street)
  handbrakeHold: 2.5,   // m/s: slower than this, the handbrake holds the car still, uphill or down
  handbrakeYaw: 1.6,
  slideGrip: 0.6,       // grip multiplier once sliding
  slideThreshold: 4,    // sideways m/s that counts as a slide
  maxSteerLow: 0.58,    // rad at walking pace
  maxSteerHigh: 0.12,   // rad at steerSpeedRef
  steerSpeedRef: 32,
  yawResponse: 13,
  steerIn: 7,         // keyboard steering ramp-in (1/s)
  steerOut: 11,          // ramp back to centre
  // the car Calvin drives: its wheels swing over and settle instead of snapping to the key (higher: quicker, more nervous)
  steerEase: 11,         // how briskly they follow into a turn (1/s): nine tenths of the lock in ~0.38 s
  steerEaseOut: 14,      // and back to centre, or over to the other side
  steerEaseMax: 4,       // the fastest they ever swing (locks per second)
  restitution: 0.2,
};

export const SAFEHOUSE = { x: 143.2, z: -84, carX: 149.8, carZ: -76, carH: Math.PI };
