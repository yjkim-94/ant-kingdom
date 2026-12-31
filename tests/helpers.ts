import { WORLD } from "../src/config/world";
import { Swarm } from "../src/sim/ants/swarm";
import { Rng } from "../src/sim/core/rng";
import { createDemoWorld } from "../src/sim/world/demoWorld";

export const { width, height } = WORLD;
export const makeSwarm = (seed: number, count: number) => {
  return new Swarm(createDemoWorld(seed, 12), count, new Rng(seed));
};
