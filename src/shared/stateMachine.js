// High-responsiveness desktop pet state machine with snappy radial follow,
// smooth continuous pose blending (zero popping), and 2nd-order spring secondary motion.

(function (globalScope) {
  function expLerp(current, target, rate, dt) {
    return current + (target - current) * (1 - Math.exp(-rate * dt));
  }

  class PetStateMachine {
    constructor(options) {
      const opts = options || {};
      // Milliseconds. A pet that is paused or runs ahead (tests, previews) brings a clock of its own.
      this.clock = opts.clock || (() => performance.now());
      this.cursorX = opts.initialX || 400;
      this.cursorY = opts.initialY || 300;
      this.petX = this.cursorX + 38;
      this.petY = this.cursorY + 12;
      this.vx = 0;
      this.vy = 0;
      this.prevVx = 0;
      this.prevVy = 0;

      // Default art faces LEFT (-X): facing = +1 looks LEFT, -1 looks RIGHT
      this.facing = 1;
      this.visualFacing = 1; // Smooth continuous 3D turn spin (+1 <-> -1)
      this.lastFlipMs = 0;
      this.turnBounce = 0;

      this.mode = 'idle'; // idle | move | click | drag | scroll | shake | rest | volume | special
      this.prevMode = 'idle';
      this.poseBlend = 1; // 0..1 smooth transition crossfade between prevMode and mode
      this.posePop = 0;   // Elastic claymation squash/overshoot impulse on pose change
      this.time = 0;
      this.walkPhase = 0;
      this.rollAngle = 0;
      this.rollVelocity = 0;
      this.moveHoldTimer = 0;

      // Continuous smooth animation blend weights (0..1) — eliminates jarring pose pops!
      this.walkBlend = 0;
      this.restBlend = 0;
      this.scrollBlend = 0;
      this.dizzyBlend = 0;
      this.dragBlend = 0;
      this.leanAngle = 0;

      // Squash & stretch + secondary 2nd-order clay spring inertia (head bend, tail, ears)
      this.landingSquash = 0;
      this.peakWalkSpeed = 0;
      this.bodyBendX = 0;
      this.bodyBendVelX = 0;
      this.tailLagX = 0;
      this.tailLagY = 0;
      this.tailVelX = 0;
      this.tailVelY = 0;
      this.earSpringY = 0;
      this.earVelY = 0;

      this.lastMoveMs = this.clock();
      this.isMouseDown = false;
      this.mouseDownX = 0;
      this.mouseDownY = 0;
      this.isDragging = false;
      this.dragVx = 0;
      this.dragVy = 0;
      this.dragSwingAngle = 0;
      this.dragSwingVel = 0;

      // Action timers
      this.clickTimer = 0;
      this.clickDuration = 0.38;
      this.clickPulse = 0;

      // Toy / prop interactive physics (spin impulse, playful idle poke, particle burst timer)
      this.propInteractTimer = 0;
      this.propInteractDuration = 0.58;
      this.propSpin = 0;
      this.propSpinVel = 0;
      this.propWiggle = 0;
      this.nextIdlePokeMs = this.clock() + 2200;

      this.scrollTimer = 0;
      this.shakeTimer = 0;
      this.volumeTimer = 0;
      this.volumeDuration = 0.74;
      this.volumeKind = 'up';

      // Shake detector (rapid reversals on X or Y axis)
      this.lastDxSign = 0;
      this.lastDySign = 0;
      this.reversalTimes = [];
      this.lastRawX = this.cursorX;
      this.lastRawY = this.cursorY;
      this.lastWakeX = this.cursorX;
      this.lastWakeY = this.cursorY;

      this.actions = {
        move: true,
        click: true,
        drag: true,
        scroll: true,
        shake: true,
        rest: true,
        volume: true,
        play: true,
        special: true
      };

      // Signature per-pet cursor interaction (shared/interactions.js)
      this.petId = opts.petId || 'shorthair';
      this.petArchetype = opts.petArchetype || 'cat';
      this.specialActions = {};
      this.specialTimer = 0;
      this.specialDuration = 1;
      this.specialDef = null;
      this.specialSource = null;
      this.specialCooldownUntilMs = 0;
      this.nextSpecialIdleMs = this.clock() + 2600;
      this.cursorSpeed = 0; // smoothed px/s, for fastPass / stillNear triggers
      this.lastCursorMs = this.clock();

      this.restDelayMs = opts.restDelayMs || 5200;
      this.stopRadius = opts.stopRadius || 36;
      this.onSoundEvent = opts.onSoundEvent || null;
    }

    setActions(actions) {
      if (actions) {
        this.actions = Object.assign({}, this.actions, actions);
        if (this.actions.special === false) this.specialTimer = 0;
      }
    }

    setPetId(petId, archetype) {
      if (petId && petId !== this.petId) {
        this.petId = petId;
        this.specialTimer = 0;
        this.specialDef = null;
        this.specialCooldownUntilMs = 0;
        this.nextSpecialIdleMs = this.clock() + 1800;
      }
      if (archetype) this.petArchetype = archetype;
    }

    setSpecialActions(specialActions) {
      if (specialActions) {
        this.specialActions = Object.assign({}, this.specialActions, specialActions);
        if (!this.isSpecialEnabled()) this.specialTimer = 0;
      }
    }

    getSpecialDef() {
      const lib = globalScope.MeowInteractions;
      return lib ? lib.getSpecialInteraction(this.petId, this.petArchetype) : null;
    }

    isSpecialEnabled() {
      return this.actions.special !== false && this.specialActions[this.petId] !== false;
    }

    // Fire the current pet's signature interaction. Returns true if it started.
    triggerSpecial(source, nowMs) {
      const t = nowMs || this.clock();
      if (!this.isSpecialEnabled()) return false;
      if (this.specialTimer > 0 || t < this.specialCooldownUntilMs) return false;
      if (this.shakeTimer > 0 || this.isDragging) return false;
      const def = this.getSpecialDef();
      if (!def) return false;
      this.specialDef = def;
      this.specialSource = source || def.trigger;
      this.specialDuration = def.duration || 1;
      this.specialTimer = this.specialDuration;
      this.specialCooldownUntilMs = t + (def.cooldownMs || 7000);
      this.nextSpecialIdleMs = t + (def.cooldownMs || 7000);
      // Face the cursor and make the themed prop react along
      const toX = this.cursorX - this.petX;
      if (Math.abs(toX) > 4) {
        const nf = toX < 0 ? 1 : -1;
        if (nf !== this.facing) {
          this.facing = nf;
          this.turnBounce = 1.0;
        }
      }
      this.propInteractTimer = this.propInteractDuration;
      this.propSpinVel = (this.facing >= 0 ? -1 : 1) * 13;
      this.propWiggle = 1.0;
      // Only reset the idle sleep clock on explicit user interaction (not ambient idle moves, so pet still naps on time!)
      if (this.specialSource === 'clickPet' || this.specialSource === 'fastPass') {
        this.lastMoveMs = t;
        this.lastWakeX = this.cursorX;
        this.lastWakeY = this.cursorY;
      }
      if (this.onSoundEvent) this.onSoundEvent('special');
      return true;
    }

    setScale(scale) {
      const sc = Math.max(0.5, Math.min(2.0, scale || 1.0));
      // Tight, responsive leash radius so the pet feels closely connected ("跟手")
      this.stopRadius = Math.round(28 * sc + 8);
    }

    setCursor(x, y, nowMs) {
      const t = nowMs || this.clock();
      const dx = x - this.lastRawX;
      const dy = y - this.lastRawY;
      const dtMs = Math.max(1, t - this.lastCursorMs);
      this.lastCursorMs = t;
      const instSpeed = (Math.hypot(dx, dy) / dtMs) * 1000;
      this.cursorSpeed = this.cursorSpeed * 0.55 + instSpeed * 0.45;
      this.lastRawX = x;
      this.lastRawY = y;
      this.cursorX = x;
      this.cursorY = y;

      // Ignore tiny 1-2px optical sensor jitter while asleep
      const wakeDist = Math.hypot(x - this.lastWakeX, y - this.lastWakeY);
      const wakeThreshold = this.mode === 'rest' ? 7 : 1.5;
      if (wakeDist >= wakeThreshold) {
        this.lastMoveMs = t;
        this.lastWakeX = x;
        this.lastWakeY = y;
      }

      if (this.isMouseDown && this.actions.drag) {
        const dragDist = Math.hypot(x - this.mouseDownX, y - this.mouseDownY);
        if (dragDist > 7) {
          this.isDragging = true;
        }
        this.dragVx = this.dragVx * 0.6 + dx * 0.4;
        this.dragVy = this.dragVy * 0.6 + dy * 0.4;
      }

      if (this.actions.shake) {
        let reversed = false;
        if (Math.abs(dx) > 13) {
          const sx = dx > 0 ? 1 : -1;
          if (this.lastDxSign !== 0 && sx !== this.lastDxSign) reversed = true;
          this.lastDxSign = sx;
        }
        if (!reversed && Math.abs(dy) > 13) {
          const sy = dy > 0 ? 1 : -1;
          if (this.lastDySign !== 0 && sy !== this.lastDySign) reversed = true;
          this.lastDySign = sy;
        }
        if (reversed) {
          this.reversalTimes.push(t);
          while (this.reversalTimes.length > 0 && t - this.reversalTimes[0] > 540) {
            this.reversalTimes.shift();
          }
          if (this.reversalTimes.length >= 4 && this.shakeTimer <= 0.15) {
            this.triggerShake();
            this.reversalTimes = [];
          }
        }
      }
    }

    onMouseDown(button, x, y) {
      if (x != null && y != null) {
        this.cursorX = x;
        this.cursorY = y;
        this.lastRawX = x;
        this.lastRawY = y;
      }
      this.lastMoveMs = this.clock();
      this.lastWakeX = this.cursorX;
      this.lastWakeY = this.cursorY;
      this.clickPulse = 1.0;

      if (button === 0) {
        this.isMouseDown = true;
        this.mouseDownX = this.cursorX;
        this.mouseDownY = this.cursorY;
        this.isDragging = false;
        this.dragVx = 0;
        this.dragVy = 0;
      }

      // Clicking the pet's own body fires its signature interaction instead
      const bodyDist = Math.hypot(this.cursorX - this.petX, this.cursorY - this.petY);
      const clickedBody = bodyDist <= Math.max(34, this.stopRadius * 0.95);
      if (clickedBody && this.triggerSpecial('clickPet')) {
        return;
      }

      if (this.actions.click && this.shakeTimer <= 0) {
        this.clickTimer = this.clickDuration;
        this.propInteractTimer = this.propInteractDuration;
        this.propSpinVel = (this.facing >= 0 ? -1 : 1) * 16;
        this.propWiggle = 1.0;
        const toClickX = this.cursorX - this.petX;
        if (Math.abs(toClickX) > 5) {
          const nf = toClickX < 0 ? 1 : -1;
          if (nf !== this.facing) {
            this.facing = nf;
            this.turnBounce = 1.0;
          }
        }
        if (this.onSoundEvent) this.onSoundEvent('click');
      }
    }

    onMouseUp(button) {
      if (button === 0) {
        if (this.isDragging) {
          this.landingSquash = 0.85;
        }
        this.isMouseDown = false;
        this.isDragging = false;
        this.dragVx = 0;
        this.dragVy = 0;
      }
    }

    onWheel(delta) {
      this.lastMoveMs = this.clock();
      this.lastWakeX = this.cursorX;
      this.lastWakeY = this.cursorY;
      if (!this.actions.scroll) return;
      const wasScrolling = this.scrollTimer > 0.05;
      this.scrollTimer = 0.5;
      this.specialTimer = 0;
      const dir = delta >= 0 ? -1 : 1;
      this.rollVelocity = dir * Math.min(20, Math.max(9.5, Math.abs(delta) * 0.1));
      if (!wasScrolling && this.onSoundEvent) {
        this.onSoundEvent('scroll');
      }
    }

    triggerShake() {
      if (!this.actions.shake) return;
      this.shakeTimer = 2.15;
      this.specialTimer = 0;
      this.clickTimer = 0;
      this.scrollTimer = 0;
      if (this.onSoundEvent) this.onSoundEvent('shake');
    }

    triggerVolume(kind) {
      this.lastMoveMs = this.clock();
      this.lastWakeX = this.cursorX;
      this.lastWakeY = this.cursorY;
      if (!this.actions.volume) return;
      this.volumeKind = kind || 'up';
      this.volumeTimer = this.volumeDuration;
      this.specialTimer = 0;
      if (this.onSoundEvent) this.onSoundEvent('volume');
    }

    step(dt, nowMs) {
      const clampedDt = Math.min(0.04, Math.max(0.001, dt));
      const t = nowMs || this.clock();
      this.time += clampedDt;

      // Decay timers & micro-bounces
      if (this.clickTimer > 0) this.clickTimer = Math.max(0, this.clickTimer - clampedDt);
      if (this.clickPulse > 0) this.clickPulse = Math.max(0, this.clickPulse - clampedDt * 4.4);
      if (this.propInteractTimer > 0) this.propInteractTimer = Math.max(0, this.propInteractTimer - clampedDt);
      if (this.propWiggle > 0) this.propWiggle = Math.max(0, this.propWiggle - clampedDt * 2.6);
      this.propSpin += this.propSpinVel * clampedDt;
      this.propSpinVel *= Math.pow(0.03, clampedDt);
      if (this.scrollTimer > 0) this.scrollTimer = Math.max(0, this.scrollTimer - clampedDt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - clampedDt);
      if (this.volumeTimer > 0) this.volumeTimer = Math.max(0, this.volumeTimer - clampedDt);
      if (this.specialTimer > 0) this.specialTimer = Math.max(0, this.specialTimer - clampedDt);
      this.cursorSpeed *= Math.pow(0.02, clampedDt);
      if (this.moveHoldTimer > 0) this.moveHoldTimer = Math.max(0, this.moveHoldTimer - clampedDt);
      if (this.landingSquash > 0) this.landingSquash = Math.max(0, this.landingSquash - clampedDt * 5.8);
      if (this.turnBounce > 0) this.turnBounce = Math.max(0, this.turnBounce - clampedDt * 9.5);

      this.dragVx *= Math.pow(0.04, clampedDt);
      this.dragVy *= Math.pow(0.04, clampedDt);

      // ---- SNAPPY, OSCILLATION-FREE RADIAL CHASE KINEMATICS ----
      const toX = this.cursorX - this.petX;
      const toY = this.cursorY - this.petY;
      const dist = Math.hypot(toX, toY);

      const activeDrag = this.isDragging && this.actions.drag;
      if (activeDrag && this.specialTimer > 0) this.specialTimer = 0;
      const activeSwat = this.clickTimer > 0 && this.actions.click;

      const activeSpecial = this.specialTimer > 0 && this.isSpecialEnabled();
      const specialApproach = activeSpecial && this.specialDef ? this.specialDef.approach : null;
      const desiredRadius = activeDrag
        ? Math.max(22, this.stopRadius * 0.62)
        : specialApproach === 'close'
        ? Math.max(18, this.stopRadius * 0.48)
        : specialApproach === 'retreat'
        ? this.stopRadius * 1.45
        : activeSwat
        ? Math.max(24, this.stopRadius * 0.72)
        : this.stopRadius;

      let stepX = 0;
      let stepY = 0;

      if (this.shakeTimer > 0) {
        const friction = Math.pow(0.001, clampedDt);
        this.vx *= friction;
        this.vy *= friction;
        stepX = this.vx * clampedDt;
        stepY = this.vy * clampedDt;
      } else if (activeDrag) {
        // Scruff-held dangling anchor right beneath cursor so pet hangs & swings like a 3D plush charm!
        const anchorX = this.cursorX + this.facing * Math.max(8, desiredRadius * 0.34);
        const anchorY = this.cursorY + Math.max(16, desiredRadius * 0.72);
        const factor = 1 - Math.exp(-26 * clampedDt);
        stepX = (anchorX - this.petX) * factor;
        stepY = (anchorY - this.petY) * factor;
        this.vx = stepX / clampedDt;
        this.vy = stepY / clampedDt;
      } else {
        // CONTINUOUS CRITICALLY-DAMPED RADIAL CHASE (ZERO START-STOP JUDDER + TRUE RETREAT FOR BUNNY/TARANTULA!)
        const excess = Math.max(0, dist - desiredRadius);
        const retreatShortfall = specialApproach === 'retreat' ? Math.max(0, desiredRadius - dist) : 0;
        let targetVx = 0;
        let targetVy = 0;
        if (excess > 0.15 && dist > 0.001) {
          const nx = toX / dist;
          const ny = toY / dist;
          const desiredSpeed = this.actions.move
            ? Math.min(2600, excess * 12.8)
            : Math.min(3200, excess * 22);
          targetVx = nx * desiredSpeed;
          targetVy = ny * desiredSpeed;
        } else if (retreatShortfall > 0.5 && dist > 0.001) {
          const nx = toX / dist;
          const ny = toY / dist;
          const backSpeed = Math.min(420, retreatShortfall * 7.5);
          targetVx = -nx * backSpeed;
          targetVy = -ny * backSpeed;
        }

        // Smooth exponential velocity tracking (rate 18/s accel, 16/s decel -> butter-smooth glide & arrival!)
        const trackRate = excess > 0.5 ? 19 : 15;
        const factor = 1 - Math.exp(-trackRate * clampedDt);
        this.vx += (targetVx - this.vx) * factor;
        this.vy += (targetVy - this.vy) * factor;

        const curSpeed = Math.hypot(this.vx, this.vy);
        if (excess <= 0.4 && curSpeed < 6) {
          if (this.peakWalkSpeed > 260) {
            this.landingSquash = Math.min(0.95, this.peakWalkSpeed / 640);
          }
          this.peakWalkSpeed = 0;
          this.vx = 0;
          this.vy = 0;
        }

        stepX = this.vx * clampedDt;
        stepY = this.vy * clampedDt;
        // Soft overshoot guard only when heading past resting ring
        if (excess > 0 && Math.hypot(stepX, stepY) > excess + 2.0) {
          const clampRatio = (excess + 1.0) / Math.max(0.001, Math.hypot(stepX, stepY));
          stepX *= clampRatio;
          stepY *= clampRatio;
          this.vx = stepX / clampedDt;
          this.vy = stepY / clampedDt;
        }
      }

      this.petX += stepX;
      this.petY += stepY;

      const movedDist = Math.hypot(stepX, stepY);
      const speed = Math.hypot(this.vx, this.vy);
      if (speed > this.peakWalkSpeed) this.peakWalkSpeed = speed;

      // Compute acceleration for secondary spring motion (tail whip & ear bounce)
      const ax = (this.vx - this.prevVx) / clampedDt;
      const ay = (this.vy - this.prevVy) / clampedDt;
      this.prevVx = this.vx;
      this.prevVy = this.vy;

      // 2nd-order damped spring for clay upper-body/head inertia (leans into takeoff & follows through on brake!)
      const bendTargetX = Math.max(-6.5, Math.min(6.5, (-ax * this.facing) * 0.0014 + (-this.vx * this.facing) * 0.0045));
      this.bodyBendVelX += ((bendTargetX - this.bodyBendX) * 160 - this.bodyBendVelX * 15) * clampedDt;
      this.bodyBendX += this.bodyBendVelX * clampedDt;

      // 2nd-order damped spring for tail & ears
      const tailTargetX = Math.max(-12, Math.min(12, (-this.vx * this.facing) * 0.012));
      const tailTargetY = Math.max(-12, Math.min(12, -this.vy * 0.014));
      this.tailVelX += ((tailTargetX - this.tailLagX) * 140 - this.tailVelX * 14) * clampedDt;
      this.tailVelY += ((tailTargetY - this.tailLagY) * 140 - this.tailVelY * 14) * clampedDt;
      this.tailLagX += this.tailVelX * clampedDt;
      this.tailLagY += this.tailVelY * clampedDt;

      const earTargetY = Math.max(-5, Math.min(5, -ay * 0.0012));
      this.earVelY += ((earTargetY - this.earSpringY) * 180 - this.earVelY * 16) * clampedDt;
      this.earSpringY += this.earVelY * clampedDt;

      // ---- STABLE HYSTERESIS FACING WITH SMOOTH 3D TURNTABLE SPIN ----
      if (this.shakeTimer <= 0 && this.scrollTimer <= 0) {
        const flipCooldownOk = t - this.lastFlipMs > 120;
        if (flipCooldownOk) {
          let desiredFacing = this.facing;
          if (speed > 40 && Math.abs(this.vx) > Math.abs(this.vy) * 0.22 && Math.abs(this.vx) > 24) {
            desiredFacing = this.vx < 0 ? 1 : -1;
          } else if (speed <= 40 && Math.abs(this.cursorX - this.petX) > 14) {
            desiredFacing = this.cursorX < this.petX ? 1 : -1;
          }
          if (desiredFacing !== this.facing) {
            this.facing = desiredFacing;
            this.lastFlipMs = t;
            this.turnBounce = 1.0;
          }
        }
      }

      // Smoothly sweep visualFacing (+1 <-> -1) over ~110ms for a tactile 3D clay figurine spin!
      if (this.visualFacing !== this.facing) {
        const flipSpeed = 18.5;
        const diff = this.facing - this.visualFacing;
        const stepFlip = Math.sign(diff) * flipSpeed * clampedDt;
        if (Math.abs(stepFlip) >= Math.abs(diff)) {
          this.visualFacing = this.facing;
        } else {
          this.visualFacing += stepFlip;
        }
      }

      // ---- SMOOTH SPEED-COUPLED GAIT CLOCK (9..16 FPS SILKY CLAYMATION CADENCE, ZERO SLIDESHOW/STROBE) ----
      if (this.actions.move && (this.mode === 'move' || speed > 18)) {
        const gaitRate = 7.4 + Math.min(5.6, speed * 0.013);
        this.walkPhase += gaitRate * clampedDt;
      }

      if (this.scrollTimer > 0) {
        this.rollAngle += this.rollVelocity * clampedDt;
        this.rollVelocity *= Math.pow(0.16, clampedDt);
      }

      // ---- SIGNATURE INTERACTION AMBIENT TRIGGERS ----
      const idleDuration = t - this.lastMoveMs;
      if (
        this.specialTimer <= 0 &&
        this.shakeTimer <= 0 &&
        this.scrollTimer <= 0 &&
        this.volumeTimer <= 0 &&
        !activeDrag &&
        this.isSpecialEnabled()
      ) {
        const def = this.getSpecialDef();
        if (def) {
          if (def.trigger === 'fastPass') {
            // Cursor sweeps past fast while close to the pet
            if (this.cursorSpeed > 850 && dist < 125) this.triggerSpecial('fastPass', t);
          } else if (def.trigger === 'stillNear') {
            // Cursor rests near the pet for a beat (but before nap time)
            if (
              idleDuration > 950 &&
              idleDuration < this.restDelayMs - 600 &&
              this.cursorSpeed < 70 &&
              dist <= this.stopRadius + 34
            ) {
              this.triggerSpecial('stillNear', t);
            }
          } else if (def.trigger === 'idleProactive') {
            // Pet starts it on its own while idling near the cursor
            if (
              idleDuration > 1700 &&
              idleDuration < this.restDelayMs - 700 &&
              dist <= this.stopRadius + 42 &&
              t >= this.nextSpecialIdleMs
            ) {
              this.triggerSpecial('idleProactive', t);
            }
          }
        }
      }

      // ---- MODE SELECTION WITH CLEAN HYSTERESIS (ZERO IDLE <-> MOVE FLICKER) ----
      const shouldStartWalk = this.actions.move && (dist > desiredRadius + 5 || speed > 36);
      const shouldKeepWalk = this.actions.move && (dist > desiredRadius + 1.5 || speed > 16 || this.moveHoldTimer > 0);
      if (shouldStartWalk) this.moveHoldTimer = 0.20;

      const nextMode =
        this.shakeTimer > 0 && this.actions.shake
          ? 'shake'
          : this.volumeTimer > 0 && this.actions.volume
          ? 'volume'
          : this.scrollTimer > 0 && this.actions.scroll
          ? 'scroll'
          : activeDrag
          ? 'drag'
          : this.specialTimer > 0 && this.isSpecialEnabled()
          ? 'special'
          : activeSwat
          ? 'click'
          : (this.mode === 'move' ? shouldKeepWalk : shouldStartWalk)
          ? 'move'
          : this.actions.rest && idleDuration > this.restDelayMs
          ? 'rest'
          : 'idle';

      if (nextMode !== this.mode) {
        this.prevMode = this.mode;
        this.mode = nextMode;
        this.poseBlend = 0;
        this.posePop = 1.0;
      }

      if (this.poseBlend < 1) {
        this.poseBlend = Math.min(1, this.poseBlend + clampedDt * 9.5);
      }
      if (this.posePop > 0) {
        this.posePop = Math.max(0, this.posePop - clampedDt * 5.2);
      }

      // Autonomous playful idle nudge at its prop before falling asleep!
      if (
        this.actions.play !== false &&
        this.mode === 'idle' &&
        idleDuration > 1600 &&
        idleDuration < this.restDelayMs - 900 &&
        t >= this.nextIdlePokeMs &&
        dist <= desiredRadius + 14
      ) {
        this.propInteractTimer = this.propInteractDuration * 0.85;
        this.propSpinVel = (this.facing >= 0 ? -1 : 1) * 9.5;
        this.propWiggle = 0.72;
        this.turnBounce = 0.55;
        this.nextIdlePokeMs = t + 2300;
      } else if (this.mode !== 'idle') {
        this.nextIdlePokeMs = t + 2000;
      }

      // ---- SMOOTH CONTINUOUS POSE BLEND WEIGHTS (ZERO SNAPPING!) ----
      const targetWalk = this.mode === 'move' ? 1 : 0;
      const targetRest = this.mode === 'rest' ? 1 : 0;
      const targetScroll = this.mode === 'scroll' ? 1 : 0;
      const targetDizzy = this.mode === 'shake' ? 1 : 0;
      const targetDrag = this.mode === 'drag' ? 1 : 0;

      this.walkBlend = expLerp(this.walkBlend, targetWalk, targetWalk ? 19 : 13, clampedDt);
      this.restBlend = expLerp(this.restBlend, targetRest, targetRest ? 4.8 : 15, clampedDt);
      this.scrollBlend = expLerp(this.scrollBlend, targetScroll, 16, clampedDt);
      this.dizzyBlend = expLerp(this.dizzyBlend, targetDizzy, targetDizzy ? 14 : 11, clampedDt);
      this.dragBlend = expLerp(this.dragBlend, targetDrag, 18, clampedDt);

      // Smooth velocity pitch lean when climbing/descending
      const targetLean =
        this.mode === 'move' && speed > 25
          ? Math.max(-0.22, Math.min(0.22, (this.vy / Math.max(140, speed)) * 0.19))
          : 0;
      this.leanAngle = expLerp(this.leanAngle, targetLean, 14, clampedDt);

      // Subtle eye gaze toward cursor hotspot
      const gx = this.cursorX - this.petX;
      const gy = this.cursorY - this.petY;
      const gDist = Math.max(1, Math.hypot(gx, gy));
      const lookX = (gx / gDist) * this.facing;
      const lookY = gy / gDist;

      // 2nd-order damped pendulum swing during scruff-held vertical drag
      const swingTarget = activeDrag
        ? Math.max(-0.42, Math.min(0.42, (this.vx * this.facing) * 0.00075))
        : 0;
      this.dragSwingVel += ((swingTarget - this.dragSwingAngle) * 130 - this.dragSwingVel * 11.5) * clampedDt;
      this.dragSwingAngle += this.dragSwingVel * clampedDt;
      const dragTilt = activeDrag ? this.dragSwingAngle : 0;

      let actionProgress = 0;
      if (this.mode === 'special') {
        actionProgress = 1 - this.specialTimer / Math.max(0.01, this.specialDuration);
      } else if (this.mode === 'click') {
        actionProgress = 1 - this.clickTimer / this.clickDuration;
      } else if (this.mode === 'volume') {
        actionProgress = 1 - this.volumeTimer / this.volumeDuration;
      }

      return {
        mode: this.mode,
        prevMode: this.prevMode,
        poseBlend: this.poseBlend,
        posePop: this.posePop,
        time: this.time,
        walkPhase: this.walkPhase,
        walkSpeed: Math.min(1, speed / 420),
        walkBlend: this.walkBlend,
        restBlend: this.restBlend,
        scrollBlend: this.scrollBlend,
        dizzyBlend: this.dizzyBlend,
        dragBlend: this.dragBlend,
        movePitch: this.leanAngle,
        dragTilt,
        bodyBendX: this.bodyBendX,
        landingSquash: this.landingSquash,
        turnBounce: this.turnBounce,
        tailLagX: this.tailLagX,
        tailLagY: this.tailLagY,
        earSpringY: this.earSpringY,
        rollAngle: this.rollAngle,
        facing: this.facing,
        visualFacing: this.visualFacing,
        lookX,
        lookY,
        actionProgress,
        clickPulse: this.clickPulse,
        propInteractProgress:
          this.propInteractTimer > 0 ? 1 - this.propInteractTimer / this.propInteractDuration : 0,
        propInteractActive: this.propInteractTimer > 0,
        propSpin: this.propSpin,
        propWiggle: this.propWiggle,
        volumeKind: this.volumeKind,
        specialActive: this.mode === 'special',
        specialKind: this.specialDef ? this.specialDef.kind : null,
        specialMotion: this.specialDef ? this.specialDef.motion : null,
        specialEffect: this.specialDef ? this.specialDef.effect : null,
        specialPose: this.specialDef ? this.specialDef.pose : null,
        specialProgress:
          this.specialTimer > 0 ? 1 - this.specialTimer / Math.max(0.01, this.specialDuration) : 0,
        specialSource: this.specialSource,
        petId: this.petId,
        petX: this.petX,
        petY: this.petY,
        cursorX: this.cursorX,
        cursorY: this.cursorY
      };
    }
  }

  globalScope.PetStateMachine = PetStateMachine;
})(typeof window !== 'undefined' ? window : globalThis);
