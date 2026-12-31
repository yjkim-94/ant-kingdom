import { M0 } from "../src/config/m0";
import { Swarm } from "../src/sim/ants/swarm";
import { Rng } from "../src/sim/core/rng";
import { createDemoWorld } from "../src/sim/world/demoWorld";

export const { width, height, surfaceY } = M0.world;
export const makeSwarm = (seed: number, count: number) => {
  const rng = new Rng(seed);
  return new Swarm(createDemoWorld(width, height, surfaceY, rng), count, rng);
};
