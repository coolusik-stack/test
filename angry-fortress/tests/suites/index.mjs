// The suites npm test runs, in order. Each is { name, what, run(t) }; see run.mjs for `t`.
import boot from './boot.mjs';
import ui from './ui.mjs';
import tutorial from './tutorial.mjs';
import campaign from './campaign.mjs';
import shop from './shop.mjs';
import worlds from './worlds.mjs';
import walk from './walk.mjs';
import shots from './shots.mjs';
import lockstep from './lockstep.mjs';
import rooted from './rooted.mjs';
import sidestep from './sidestep.mjs';
import modes from './modes.mjs';
import layout from './layout.mjs';
import floors from './floors.mjs';
import online from './online.mjs';
import relay from './relay.mjs';
import cpu from './cpu.mjs';
import perf from './perf.mjs';
import look3d from './look3d.mjs';

export const SUITES = [boot, ui, layout, tutorial, campaign, shop, worlds, walk, shots, lockstep, rooted, sidestep, modes, floors, online, relay, cpu, perf, look3d];
