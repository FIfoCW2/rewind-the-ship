import {
  FOV_Y_DEG,
  SHIP_BASE_Y,
  blenderToThree
} from '../src/coordinates.js';
import { bobAt, electricalFactor, flapAt, frameAt, pulleyAt, travelAt } from '../src/preview.js';
import { Vector3 } from 'three';

const state = {
  animar: 1,
  percurso: 0,
  velocidade: 6,
  batimento: 18,
  tempestade: 0.8
};

const errors = [];
const expect = (name, value, wanted, eps = 1e-6) => {
  if (Math.abs(value - wanted) > eps) errors.push(`${name}: ${value} ≠ ${wanted}`);
};

expect('quadro inicial', frameAt(0), 1);
expect('avanço inicial', travelAt(0, state), 0);
expect('avanço em 2 s', travelAt(2, state), 12);
expect('batimento inicial', flapAt(0, state), 22);
expect('roldana inicial', pulleyAt(0, state), 0);
expect('oscilação inicial', bobAt(0, state), 0.16 * Math.sin(0.07));
expect('altura-base da nave', SHIP_BASE_Y, 8.06);
expect('fov vertical', FOV_Y_DEG, 26.499, 0.01);

const cam = blenderToThree(0, -78, 17, new Vector3());
expect('câmera x', cam.x, 0);
expect('câmera y', cam.y, 17);
expect('câmera z', cam.z, 78);
const target = blenderToThree(0, 7, 8, new Vector3());
expect('alvo y', target.y, 8);
expect('alvo z', target.z, -7);

const factor = electricalFactor(0, 0, 0.8);
const manual = 0.1 + 0.8 * (0.65 + 0.35 * Math.sin(0.35));
expect('escala elétrica', factor, manual);
expect('escala elétrica estável', electricalFactor(0, 3, 0.8), electricalFactor(0, 3, 0.8));

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log('Expressões da prévia, FOV e conversão de eixos conferidos.');
