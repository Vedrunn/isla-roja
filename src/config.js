// Shared driving constants. Per-car numbers (mass, torque, gearing, grip) live in MODELS in car.js.
export const DRIVE = {
  rolling: 0.15,        // rolling resistance (m/s²)
  traction: 7.2,        // max drive accel before wheelspin (m/s²)
  engineBrake: 0.28,    // fraction of peak torque the engine drags with when off throttle
  handbrakeGrip: 0.18,  // lateral grip multiplier with the handbrake on
  handbrakeYaw: 1.6,
  slideGrip: 0.6,       // grip multiplier once sliding
  slideThreshold: 4,    // sideways m/s that counts as a slide
  maxSteerLow: 0.58,    // rad at walking pace
  maxSteerHigh: 0.12,   // rad at steerSpeedRef
  steerSpeedRef: 32,
  yawResponse: 11,
  steerIn: 4.5,         // keyboard steering ramp-in (1/s)
  steerOut: 8,          // ramp back to centre
  restitution: 0.2,
  shiftTime: 0.22,      // clutch-in time per manual shift (s)
};

export const SAFEHOUSE = { x: 143.2, z: -84, carX: 149.8, carZ: -76, carH: Math.PI };
