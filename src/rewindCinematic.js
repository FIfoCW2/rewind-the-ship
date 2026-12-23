import * as THREE from 'three';

const smooth = (value) => { const t = THREE.MathUtils.clamp(value, 0, 1); return t * t * (3 - 2 * t); };

/** Absolute phase progress keeps camera, glow and spin in sync at any FPS. */
export function cinematicFrame(phase, progress = 0, reduced = false) {
  if (phase === 'winding') {
    return {
      focus: smooth(progress / .3),
      spin: smooth((progress - .3) / .58),
      glow: .2 + .8 * smooth((progress - .2) / .7),
      dim: (reduced ? .5 : .88) * smooth(progress / .25)
    };
  }
  if (phase === 'rewinding') {
    const focus = 1 - smooth((progress - .12) / .7);
    return { focus, spin: 1, glow: 1 - smooth(progress), dim: (reduced ? .5 : .88) * focus };
  }
  return { focus: 0, spin: 0, glow: 0, dim: phase === 'impact' ? .52 : 0 };
}

export function createRewindCinematic(stage, camera) {
  const veil = document.createElement('div');
  veil.className = 'time-veil'; veil.setAttribute('aria-hidden', 'true'); stage.append(veil);
  const caption = document.createElement('div');
  caption.className = 'time-caption'; caption.setAttribute('role', 'status'); stage.append(caption);
  const focus = new THREE.Vector3();
  const close = new THREE.PerspectiveCamera();
  const baseRotation = new THREE.Quaternion();
  const offset = new THREE.Vector3();
  let lastPhase = '';
  return {
    update({ phase, progress, ship, reduced }) {
      const frame = cinematicFrame(phase, progress, reduced);
      veil.style.opacity = String(frame.dim);
      const focusing = phase === 'winding' || phase === 'rewinding';
      stage.classList.toggle('time-closeup', focusing);
      if (phase !== lastPhase) {
        caption.textContent = phase === 'winding' ? 'INVERTENDO A AMPULHETA' : phase === 'rewinding' ? 'REBOBINANDO O TEMPO' : '';
        lastPhase = phase;
      }
      caption.style.opacity = focusing ? '1' : '0';
      if (frame.focus <= 0) return;
      ship.model.updateMatrixWorld(true);
      ship.controls.nodes.get('Hourglass_Flip').getWorldPosition(focus);
      // Focus the actual articulated hourglass, never a separate screen copy.
      close.position.copy(focus).add(offset.set(0, .45, reduced ? 18 : 7.5));
      close.lookAt(focus);
      baseRotation.copy(camera.quaternion);
      camera.position.lerp(close.position, frame.focus * (reduced ? .48 : 1));
      camera.quaternion.slerpQuaternions(baseRotation, close.quaternion, frame.focus * (reduced ? .48 : 1));
      camera.updateMatrixWorld(true);
    }
  };
}
