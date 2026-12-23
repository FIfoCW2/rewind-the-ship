import { cinematicFrame } from './rewindCinematic.js';
import * as THREE from 'three';
import { SHIP_ARM_X, SHIP_BASE_Y } from './coordinates.js';
import { glowSprite } from './fx/glow.js';
import { shipX, shipY } from './game/simulation.js';
import { bobAt, flapAt, pulleyAt } from './preview.js';

const RING_GLOW = new THREE.Color(0.35, 0.92, 1);
const HOURGLASS_GLOW = new THREE.Color('#ffb84a');
/** Voltas extras da roldana no rewind. Inteiras, para não haver salto quando o efeito termina. */
const REVERSE_TURNS = 3;
/** Voltas da ampulheta no eixo do carrinho no giro que antecede o rewind. Inteiras mais meia: ela pousa invertida e main.js soma 180° quando o rewind começa. */
const HOURGLASS_TURNS = 1.5;
const smooth = (t) => t * t * (3 - 2 * t);

function wrapAngle(angle) {
  const turn = Math.PI * 2;
  return angle - turn * Math.round(angle / turn);
}

/** Troca os materiais da peça por cópias: cobre, vidro e areia são compartilhados com o resto da nave. */
function ownMaterials(part) {
  const materials = [];
  part.traverse((node) => {
    if (!node.isMesh) return;
    const own = (material) => {
      const copy = material.clone();
      copy.userData.baseEmissive = copy.emissive.clone();
      copy.userData.baseIntensity = copy.emissiveIntensity;
      copy.userData.baseOpacity = copy.opacity;
      materials.push(copy);
      return copy;
    };
    node.material = Array.isArray(node.material) ? node.material.map(own) : own(node.material);
  });
  return materials;
}

export function createShipFx(ship) {
  const ringMaterials = ownMaterials(ship.model.getObjectByName('Front_Ring'));
  const halo = glowSprite(RING_GLOW, 0);
  halo.name = 'Aro • brilho do rewind';
  halo.scale.setScalar(2.6);
  ship.controls.nodes.get('Ring').add(halo);

  const hourglassMaterials = ownMaterials(ship.model.getObjectByName('Hourglass'));
  const sandHalo = glowSprite(HOURGLASS_GLOW, 0);
  sandHalo.name = 'Ampulheta • brilho do giro';
  ship.controls.nodes.get('Hourglass_Flip').add(sandHalo);

  let ringApplied = -1;
  function setRingGlow(amount) {
    const value = Math.max(0, Math.min(1.5, amount));
    if (Math.abs(value - ringApplied) < 1e-3) return;
    ringApplied = value;
    for (const material of ringMaterials) {
      material.emissive.copy(material.userData.baseEmissive).lerp(RING_GLOW, Math.min(1, value * 1.5));
      material.emissiveIntensity = material.userData.baseIntensity + value * 2.4;
    }
    halo.material.opacity = Math.min(1, value * 0.85);
    halo.scale.setScalar(2.4 + value * 1.8);
  }

  let sandApplied = -1;
  function setHourglassGlow(amount) {
    const value = Math.max(0, Math.min(1, amount));
    if (Math.abs(value - sandApplied) < 1e-3) return;
    sandApplied = value;
    for (const material of hourglassMaterials) {
      material.emissive.copy(material.userData.baseEmissive).lerp(HOURGLASS_GLOW, Math.min(1, value * 1.4));
      material.emissiveIntensity = material.userData.baseIntensity + value * 3.2;
      if (material.transparent) material.opacity = material.userData.baseOpacity + (1 - material.userData.baseOpacity) * 0.45 * value;
    }
    sandHalo.material.opacity = value;
    sandHalo.scale.setScalar(1.2 + value * 1.8);
  }

  return { setRingGlow, setHourglassGlow, flipDegrees: 0 };
}

/** Prévia Blender: expressões absolutas do montador, sem gameplay. */
export function applyPreviewPose(ship, preview) {
  const t = preview.time;
  for (const [name, degrees] of Object.entries(preview.wingOffsets)) ship.controls.setWing(name, { flapDegrees: degrees });
  ship.controls.setWings({ flapDegrees: flapAt(t, preview), sweepDegrees: 0, diagonalDegrees: 0, fold: 0 });
  ship.controls.setAttitude({ pitchDegrees: 0, rollDegrees: Math.sin(t * .7) * 5, yawDegrees: Math.sin(t * .4) * 3 });
  if (preview.pulleyAuto) preview.pulleyAngle = pulleyAt(t, preview);
  ship.controls.setPulleyRotation(preview.pulleyAngle);
  ship.controls.setHourglass({
    height: preview.hourglass.height,
    flipDegrees: preview.hourglass.flip,
    swayDegrees: preview.hourglass.sway
  });
  ship.controls.setPropulsion(preview.potencia);
  ship.model.position.set(
    SHIP_ARM_X + preview.percurso + preview.animar * preview.velocidade * t,
    SHIP_BASE_Y + preview.altitude + bobAt(t, preview),
    0
  );
  ship.model.visible = true;
}

/**
 * Partida: asas, atitude, roldana, ampulheta e propulsor vêm do estado desenhado,
 * que durante o rewind é o histórico percorrido ao contrário.
 * cue.windup: progresso 0–1 do giro da ampulheta antes do rewind, ou null.
 * cue.rewind: progresso 0–1 do rewind ou null. cue.shake: tremor do impacto em metros.
 */
export function applyGamePose(ship, fx, display, panel, cue) {
  const s = display.ship;
  const winding = cue.windup !== null;
  const rewinding = cue.rewind !== null;
  const cinema = cinematicFrame(winding ? 'winding' : rewinding ? 'rewinding' : 'playing', winding ? cue.windup : cue.rewind || 0, panel.effectsReduced);
  const w = winding ? cinema.spin : 0;
  const lift = winding ? Math.sin(cue.windup * Math.PI) : 0;
  const p = rewinding ? smooth(cue.rewind) : 0;
  const bell = rewinding ? Math.sin(cue.rewind * Math.PI) : 0;

  for (const [name, degrees] of Object.entries(panel.wingOffsets)) ship.controls.setWing(name, { flapDegrees: degrees });
  const diagonal = Math.abs(s.ix) > 0.2 && Math.abs(s.iy) > 0.2 ? s.iy * 8 : 0;
  ship.controls.setWings({
    flapDegrees: 22 + panel.batimento * Math.sin(s.flap) + s.iy * 10,
    sweepDegrees: -s.ix * 8 - s.boost * 10,
    diagonalDegrees: diagonal,
    fold: 0.3 * bell
  });
  const rawRoll = (s.roll || 0) * (panel.effectsReduced ? .25 : 1) + (panel.effectsReduced ? 0 : s.spinAngle || 0);
  const showcase = cinema.focus;
  ship.controls.setAttitude({
    pitchDegrees: (s.pitch + cue.shakePitch) * (1 - showcase),
    rollDegrees: rawRoll + (Math.round(rawRoll / 360) * 360 - rawRoll) * showcase,
    yawDegrees: (s.yaw || 0) * (panel.effectsReduced ? .25 : 1) * (1 - showcase)
  });

  const base = panel.pulleyAuto ? s.pulley : panel.pulleyAngle;
  if (panel.pulleyAuto) panel.pulleyAngle = wrapAngle(s.pulley);
  ship.controls.setPulleyRotation(base - Math.PI * 2 * REVERSE_TURNS * p);

  ship.controls.setHourglass({
    height: panel.hourglass.height + 0.07 * lift,
    flipDegrees: panel.hourglass.flip + fx.flipDegrees + 360 * HOURGLASS_TURNS * w,
    swayDegrees: panel.hourglass.sway + s.sway + (rewinding ? 12 * Math.sin(cue.rewind * Math.PI * 4) * (1 - cue.rewind) : 0)
  });
  ship.controls.setPropulsion(rewinding ? 0.2 : s.power * (panel.potencia / 0.65));
  fx.setRingGlow(cue.ringGlow);
  fx.setHourglassGlow(cinema.glow);

  ship.model.position.set(shipX(display) + cue.shakeX, shipY(display) + cue.shakeY, 0);
  const blinking = s.invuln > 0 && !rewinding && Math.floor(display.time * 14) % 2 === 0;
  ship.model.visible = !blinking;
}
