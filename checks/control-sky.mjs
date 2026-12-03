// Control for sky-check.mjs: the same check with the x flip removed (the easy mistake). It must fail.
import { check } from './sky-check.mjs';

check('vec3(d.x, d.y, d.z)');
console.log('control passed: sky-check cannot tell a mirrored sky');
