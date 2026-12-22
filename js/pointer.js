/* ============ 手势实时视觉反馈：食指金色光点拖尾 + 握拳蓄力能量球 ============ */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  function makeGlowTexture(inner, outer) {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, inner);
    grd.addColorStop(0.4, inner);
    grd.addColorStop(1, outer);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  const GOLD_DOT = makeGlowTexture("rgba(255,246,214,1)", "rgba(217,184,120,0)");
  const ORB_TEX  = makeGlowTexture("rgba(255,242,190,1)", "rgba(234,201,149,0)");
  const CORE_TEX = makeGlowTexture("rgba(255,255,255,1)", "rgba(255,224,160,0)");

  // 星光拖尾粒子池
  class TrailPool {
    constructor(scene, count) {
      this.count = count;
      this.pos = new Float32Array(count * 3);
      this.col = new Float32Array(count * 3);
      this.vel = new Float32Array(count * 3);
      this.life = new Float32Array(count);
      this.maxLife = new Float32Array(count);
      for (let i = 0; i < count; i++) { this.pos[i * 3 + 1] = -999; this.life[i] = 0; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.07, map: GOLD_DOT, transparent: true, depthWrite: false,
        vertexColors: true, blending: THREE.AdditiveBlending, opacity: 0.9, sizeAttenuation: true,
      });
      this.points = new THREE.Points(geo, mat);
      this.points.frustumCulled = false;
      this.points.visible = false;
      scene.add(this.points);
      this.cursor = 0;
    }
    emit(x, y, z) {
      const i = this.cursor; this.cursor = (this.cursor + 1) % this.count;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = (Math.random() - 0.5) * 0.03;
      this.vel[i * 3 + 1] = (Math.random() - 0.5) * 0.02 - 0.012;
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.03;
      this.col[i * 3] = 0.94; this.col[i * 3 + 1] = 0.79; this.col[i * 3 + 2] = 0.50;
      this.maxLife[i] = 0.45 + Math.random() * 0.4;
      this.life[i] = this.maxLife[i];
    }
    update(dt) {
      let any = false;
      for (let i = 0; i < this.count; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
        this.pos[i * 3] += this.vel[i * 3] * dt * 60;
        this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt * 60;
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt * 60;
        any = true;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.visible = any;
    }
    clear() {
      for (let i = 0; i < this.count; i++) { this.life[i] = 0; this.pos[i * 3 + 1] = -999; }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.visible = false;
    }
  }

  // 能量汇聚粒子池（金色 / 粉色粒子持续向能量球位置汇聚）
  class GatherPool {
    constructor(scene, count) {
      this.count = count;
      this.pos = new Float32Array(count * 3);
      this.col = new Float32Array(count * 3);
      this.life = new Float32Array(count);
      for (let i = 0; i < count; i++) { this.pos[i * 3 + 1] = -999; this.life[i] = 0; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.06, map: GOLD_DOT, transparent: true, depthWrite: false,
        vertexColors: true, blending: THREE.AdditiveBlending, opacity: 0.85, sizeAttenuation: true,
      });
      this.points = new THREE.Points(geo, mat);
      this.points.frustumCulled = false;
      this.points.visible = false;
      scene.add(this.points);
      this.cursor = 0;
    }
    emit(cx, cy, cz, charge) {
      const n = 2 + Math.floor(charge * 4);
      for (let k = 0; k < n; k++) {
        const i = this.cursor; this.cursor = (this.cursor + 1) % this.count;
        const a = Math.random() * Math.PI * 2;
        const r = 2.4 + Math.random() * 2.6;
        this.pos[i * 3] = cx + Math.cos(a) * r;
        this.pos[i * 3 + 1] = cy + Math.sin(a) * r * 0.55;
        this.pos[i * 3 + 2] = cz + (Math.random() - 0.5) * 2;
        const pink = Math.random() > 0.5;
        this.col[i * 3] = pink ? 0.96 : 0.93;
        this.col[i * 3 + 1] = pink ? 0.71 : 0.79;
        this.col[i * 3 + 2] = pink ? 0.78 : 0.50;
        this.life[i] = 0.95;
      }
    }
    update(dt, cx, cy, cz) {
      let any = false;
      for (let i = 0; i < this.count; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
        // 每帧重新指向能量球当前位置（手移动时粒子持续被“吸”向光球）
        const dx = cx - this.pos[i * 3];
        const dy = cy - this.pos[i * 3 + 1];
        const dz = cz - this.pos[i * 3 + 2];
        const d = Math.hypot(dx, dy, dz);
        if (d < 0.12) { this.life[i] = 0; this.pos[i * 3 + 1] = -999; continue; }
        const sp = Math.min(0.16, d * 2.6) * dt * 60;
        this.pos[i * 3] += (dx / d) * sp;
        this.pos[i * 3 + 1] += (dy / d) * sp;
        this.pos[i * 3 + 2] += (dz / d) * sp;
        any = true;
      }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.visible = any;
    }
    clear() {
      for (let i = 0; i < this.count; i++) { this.life[i] = 0; this.pos[i * 3 + 1] = -999; }
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.visible = false;
    }
  }

  class PointerSystem {
    constructor(scene) {
      this.scene = scene;
      this._raycaster = new THREE.Raycaster();
      this._camera = null;

      // 食指金色光点
      this.tip = new THREE.Sprite(new THREE.SpriteMaterial({
        map: GOLD_DOT, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.95,
      }));
      this.tip.scale.set(0.14, 0.14, 1);
      this.tip.visible = false;
      scene.add(this.tip);

      // 悬停进度环：金色圆形环，随停留时长逐渐填满（canvas 每推理帧重绘）
      this._ringCanvas = document.createElement("canvas");
      this._ringCanvas.width = this._ringCanvas.height = 128;
      this._ringCtx = this._ringCanvas.getContext("2d");
      this._ringTex = new THREE.CanvasTexture(this._ringCanvas);
      this.progressRing = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this._ringTex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.95,
      }));
      this.progressRing.scale.set(0.5, 0.5, 1);
      this.progressRing.visible = false;
      scene.add(this.progressRing);
      this._progress = 0;

      this.trail = new TrailPool(scene, 140);

      // 掌心金色星光拖尾（手掌连续控制相册时的跟随反馈）
      this.palmTrail = new TrailPool(scene, 90);
      this._palmTarget = new THREE.Vector3(0, 0, 0.6);
      this._palmPos = new THREE.Vector3(0, 0, 0.6);
      this._palmActive = false;
      this._palmMoving = false;
      this._palmTimer = 0;
      this._lastPalmNdc = new THREE.Vector2(0, 0);

      // 握拳能量球：外层光晕 + 内层亮核
      this.orb = new THREE.Sprite(new THREE.SpriteMaterial({
        map: ORB_TEX, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0,
      }));
      this.orb.visible = false;
      scene.add(this.orb);
      this.orbCore = new THREE.Sprite(new THREE.SpriteMaterial({
        map: CORE_TEX, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0,
      }));
      this.orbCore.visible = false;
      scene.add(this.orbCore);

      this.gather = new GatherPool(scene, 320);

      this._tipTarget = new THREE.Vector3(0, 0, 1.6);
      this._orbTarget = new THREE.Vector3(0, 0, 1.6);
      this._tipPos = new THREE.Vector3(0, 0, 1.6);
      this._orbPos = new THREE.Vector3(0, 0, 1.6);
      this._tipActive = false;
      this._charging = false;
      this._charge = 0;
      this._trailTimer = 0;
      this._gatherTimer = 0;

      // One Euro Filter 自适应滤波：快速移动跟手、静止去抖（minCutoff, beta, dCutoff）
      this._fx = new OneEuroFilter(1.3, 0.45, 1.0);
      this._fy = new OneEuroFilter(1.3, 0.45, 1.0);
    }

    setCamera(cam) { this._camera = cam; }

    // 屏幕归一化坐标（-1..1）→ 世界坐标（固定 z 平面）
    screenToWorld(nx, ny, z) {
      if (!this._camera) return new THREE.Vector3(0, 0, z);
      this._raycaster.setFromCamera(new THREE.Vector2(nx, ny), this._camera);
      const ray = this._raycaster.ray;
      if (Math.abs(ray.direction.z) < 1e-6) return new THREE.Vector3(ray.origin.x, ray.origin.y, z);
      const t = (z - ray.origin.z) / ray.direction.z;
      return new THREE.Vector3(
        ray.origin.x + ray.direction.x * t,
        ray.origin.y + ray.direction.y * t,
        z
      );
    }

    // 更新食指光点目标位置（每推理帧调用，内部用 One Euro Filter 去抖 / 跟手）
    setTip(nx, ny, t) {
      const now = t || performance.now();
      const fx = this._fx.filter(nx, now);
      const fy = this._fy.filter(ny, now);
      this._tipTarget = this.screenToWorld(fx, fy, 1.6);
      this._tipActive = true;
    }

    // 更新掌心位置（0..1 屏幕坐标），移动时发射金色星光拖尾
    setPalm(x, y) {
      const nx = x * 2 - 1, ny = -(y * 2 - 1);
      const first = !this._palmActive;   // 首次进入不判移动，避免误撒星光
      this._palmMoving = !first && Math.hypot(nx - this._lastPalmNdc.x, ny - this._lastPalmNdc.y) > 0.004;
      this._lastPalmNdc.set(nx, ny);
      this._palmTarget = this.screenToWorld(nx, ny, 0.6);
      this._palmActive = true;
    }

    hidePalm() {
      this._palmActive = false;
      this._palmMoving = false;
      this.palmTrail.clear();
    }

    hideTip() {
      this._tipActive = false;
      this.tip.visible = false;
      this._fx.reset();
      this._fy.reset();
      this.trail.clear();
      this.setProgress(0);
    }

    // 悬停进度 0..1：0 隐藏进度环，>0 按比例绘制金色圆环（从顶部顺时针填充）
    setProgress(p) {
      const v = Math.max(0, Math.min(1, p || 0));
      this._progress = v;
      if (v <= 0.001) { this.progressRing.visible = false; return; }
      this.progressRing.visible = true;
      this._drawRing(v);
    }

    _drawRing(p) {
      const c = this._ringCanvas, g = this._ringCtx, r = c.width / 2 - 7;
      g.clearRect(0, 0, c.width, c.height);
      const cx = c.width / 2, cy = c.height / 2;
      // 底环（暗金）
      g.strokeStyle = "rgba(255,224,160,0.22)";
      g.lineWidth = 6;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      // 进度弧（从顶部开始顺时针）
      g.strokeStyle = "rgba(255,240,202,0.98)";
      g.lineWidth = 9;
      g.lineCap = "round";
      g.beginPath();
      g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
      g.stroke();
      this._ringTex.needsUpdate = true;
    }

    // 握拳蓄力：更新能量球位置与蓄力值（0..1）
    setOrb(nx, ny, charge) {
      this._orbTarget = this.screenToWorld(nx, ny, 1.7);
      this._charge = Math.max(0, Math.min(1, charge));
      this._charging = true;
    }

    // 停止蓄力（能量球自然消散）
    clearOrb() {
      this._charging = false;
      this.gather.clear();
    }

    update(dt, elapsed) {
      // 食指光点：平滑跟随 + 呼吸 + 拖尾
      if (this._tipActive) {
        // One Euro 已去抖，此处仅用快速插值消除 25fps 推理的台阶感，不引入额外延迟
        this._tipPos.lerp(this._tipTarget, Math.min(1, dt * 35));
        this.tip.position.copy(this._tipPos);
        this.tip.visible = true;
        const s = 0.14 + Math.sin(elapsed * 6) * 0.03;
        this.tip.scale.set(s, s, 1);
        this._trailTimer -= dt;
        if (this._trailTimer <= 0) {
          this._trailTimer = 0.036;
          this.trail.emit(this._tipPos.x, this._tipPos.y, this._tipPos.z);
        }
      } else {
        this.tip.visible = false;
      }
      this.trail.update(dt);

      // 掌心金色星光拖尾：平滑跟随 + 移动时撒星光（静止不撒，避免堆积）
      if (this._palmActive) {
        this._palmPos.lerp(this._palmTarget, Math.min(1, dt * 22));
        if (this._palmMoving) {
          this._palmTimer -= dt;
          if (this._palmTimer <= 0) {
            this._palmTimer = 0.05;
            this.palmTrail.emit(this._palmPos.x, this._palmPos.y, this._palmPos.z);
          }
        }
      }
      this.palmTrail.update(dt);

      // 悬停进度环：跟随光点位置，轻微呼吸
      if (this._progress > 0 && this._tipActive) {
        this.progressRing.position.copy(this._tipPos);
        const rs = 0.5 + Math.sin(elapsed * 7) * 0.025;
        this.progressRing.scale.set(rs, rs, 1);
      } else {
        this.progressRing.visible = false;
      }

      // 能量球：蓄力增大变亮 / 释放后消散
      if (this._charging) {
        this._orbPos.lerp(this._orbTarget, Math.min(1, dt * 16));
        this.orb.position.copy(this._orbPos);
        this.orbCore.position.copy(this._orbPos);
        const os = 0.5 + this._charge * 1.5;
        this.orb.scale.set(os, os, 1);
        this.orbCore.scale.set(os * 0.42, os * 0.42, 1);
        this.orb.material.opacity = 0.5 + this._charge * 0.5;
        this.orbCore.material.opacity = 0.7 + this._charge * 0.3;
        this.orb.visible = this.orbCore.visible = true;
        this._gatherTimer -= dt;
        if (this._gatherTimer <= 0) {
          this._gatherTimer = 0.04;
          this.gather.emit(this._orbPos.x, this._orbPos.y, this._orbPos.z, this._charge);
        }
      } else if (this.orb.visible) {
        this.orb.material.opacity = Math.max(0, this.orb.material.opacity - dt * 5);
        this.orbCore.material.opacity = Math.max(0, this.orbCore.material.opacity - dt * 5);
        if (this.orb.material.opacity <= 0.02) {
          this.orb.visible = false;
          this.orbCore.visible = false;
        }
      }
      this.gather.update(dt, this._orbPos.x, this._orbPos.y, this._orbPos.z);
    }
  }

  global.PointerSystem = PointerSystem;
})(window);
