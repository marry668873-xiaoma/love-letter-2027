/* ============ 跨年烟花秀：火箭升空 + 爆炸扩散 + 重力拖尾 + 爱心 / 金瀑布 ============ */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  function glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,250,240,1)");
    grd.addColorStop(0.35, "rgba(255,220,200,0.7)");
    grd.addColorStop(1, "rgba(255,180,180,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  const COLORS = {
    gold:  new THREE.Color(0xeac995),
    pink:  new THREE.Color(0xeaa5b8),
    purple:new THREE.Color(0xb89ce0),
    white: new THREE.Color(0xfff3df),
  };
  const BURST_KEYS = ["gold", "pink", "purple", "white"];

  // 爱心曲线方向（单位向量）
  function heartDir(t) {
    const hx = 16 * Math.pow(Math.sin(t), 3);
    const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    const m = Math.hypot(hx, hy) || 1;
    return { x: hx / m, y: hy / m };
  }

  class FireworkShow {
    constructor(scene) {
      this.scene = scene;
      this.N = 2200;
      this.pos = new Float32Array(this.N * 3);
      this.col = new Float32Array(this.N * 3);
      this.vel = new Float32Array(this.N * 3);
      this.life = new Float32Array(this.N);
      this.maxLife = new Float32Array(this.N);
      this.grav = new Float32Array(this.N);
      this.rockets = [];
      this.cursor = 0;
      this.active = false;
      this.timer = 0;
      this.endAt = 0;

      for (let i = 0; i < this.N; i++) { this.pos[i * 3 + 1] = -999; this.life[i] = 0; }

      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      this.geometry.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
      this.material = new THREE.PointsMaterial({
        size: 0.11, map: glowTexture(), vertexColors: true, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95, sizeAttenuation: true,
      });
      this.points = new THREE.Points(this.geometry, this.material);
      this.points.frustumCulled = false;
      this.scene.add(this.points);

      // 音效事件钩子：升空 / 绽放与画面动画事件同步
      this.onLaunch = null;
      this.onBoom = null;
    }

    start(durationSec) {
      this.active = true;
      this.endAt = performance.now() + durationSec * 1000;
      this.timer = 0;
      for (let k = 0; k < 4; k++) this._spawnRocket();   // 开场齐射
    }
    stop() {
      this.active = false;
      this.rockets.length = 0;
      // 及时回收存活粒子，避免结束后继续积分空转
      for (let i = 0; i < this.N; i++) {
        this.life[i] = 0;
        this.pos[i * 3 + 1] = -999;
      }
      this.geometry.attributes.position.needsUpdate = true;
    }

    _free() {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.N;
      return i;
    }

    _spawnRocket() {
      const roll = Math.random();
      let type = "sphere";
      if (roll > 0.82) type = "heart";
      else if (roll > 0.7) type = "waterfall";
      const key = BURST_KEYS[(Math.random() * BURST_KEYS.length) | 0];
      this.rockets.push({
        x: (Math.random() - 0.5) * 11,
        y: -3.2,
        z: -0.5 - Math.random() * 2.5,
        vx: (Math.random() - 0.5) * 0.02,
        vy: 0.06 + Math.random() * 0.03,
        targetY: 0.8 + Math.random() * 3.0,
        color: key,
        type,
      });
      if (this.onLaunch) this.onLaunch();
    }

    _explode(r) {
      const n = r.type === "waterfall" ? 110 : 170 + ((Math.random() * 70) | 0);
      const base = COLORS[r.color];
      for (let k = 0; k < n; k++) {
        const i = this._free();
        let dx, dy, speed, spread;
        if (r.type === "heart") {
          const d = heartDir((k / n) * Math.PI * 2);
          dx = d.x; dy = d.y;
          speed = 0.06 + Math.random() * 0.03;
          spread = 0.5 + Math.random() * 0.9;
        } else if (r.type === "waterfall") {
          dx = (Math.random() - 0.5) * 0.3;
          dy = -(0.15 + Math.random() * 0.25);
          speed = 0.03;
          spread = 0.3 + Math.random() * 0.5;
        } else {
          const th = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          dx = Math.sin(phi) * Math.cos(th);
          dy = Math.cos(phi);
          speed = 0.07 + Math.random() * 0.05;
          spread = 0.6 + Math.random() * 1.5;
        }
        this.pos[i * 3] = r.x + dx * spread;
        this.pos[i * 3 + 1] = r.y + dy * spread;
        this.pos[i * 3 + 2] = r.z + (Math.random() - 0.5) * 0.3;
        this.vel[i * 3] = dx * speed;
        this.vel[i * 3 + 1] = dy * speed;
        this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.02;
        const c = base.clone().lerp(COLORS.white, Math.random() * 0.3);
        this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
        this.maxLife[i] = r.type === "waterfall" ? 2.0 + Math.random() * 0.8 : 1.6 + Math.random() * 0.7;
        this.life[i] = this.maxLife[i];
        this.grav[i] = r.type === "waterfall" ? 0.008 : 0.01;
      }
      if (this.onBoom) this.onBoom(r.x, r.y);   // 传烟花位置，供立体声左右声道映射
    }

    // 供高潮阶段直接补一束烟花
    burstOnce() { this._spawnRocket(); }

    // 隔空释放烟花：在指定世界坐标 (x, y) 瞬间绽放，size ∈ [0,1] 控制规模与生命
    // （自由烟花互动模式用，不进入 start/stop 定时流程，粒子直接由 update 积分）
    explodeAt(x, y, size) {
      size = Math.max(0.25, Math.min(1, size || 0.5));
      const typeRoll = Math.random();
      const type = typeRoll > 0.78 ? "heart" : "sphere";
      const color = BURST_KEYS[(Math.random() * BURST_KEYS.length) | 0];
      const n = Math.round((130 + Math.random() * 40) * (0.6 + size * 0.8));
      const base = COLORS[color];
      for (let k = 0; k < n; k++) {
        const i = this._free();
        let dx, dy, speed, spread;
        if (type === "heart") {
          const d = heartDir((k / n) * Math.PI * 2);
          dx = d.x; dy = d.y;
          speed = 0.06 + Math.random() * 0.04;
          spread = (0.5 + Math.random() * 0.9) * (0.5 + size * 0.9);
        } else {
          const th = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          dx = Math.sin(phi) * Math.cos(th);
          dy = Math.cos(phi);
          speed = 0.07 + Math.random() * 0.05;
          spread = (0.6 + Math.random() * 1.5) * (0.6 + size * 0.8);
        }
        this.pos[i * 3] = x + dx * spread;
        this.pos[i * 3 + 1] = y + dy * spread;
        this.pos[i * 3 + 2] = -1.0 + (Math.random() - 0.5) * 0.35;
        this.vel[i * 3] = dx * speed;
        this.vel[i * 3 + 1] = dy * speed;
        this.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.02;
        const c = base.clone().lerp(COLORS.white, Math.random() * 0.3);
        this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
        this.maxLife[i] = (1.6 + Math.random() * 0.7) * (0.7 + size * 0.6);
        this.life[i] = this.maxLife[i];
        this.grav[i] = 0.01;
      }
      if (this.onBoom) this.onBoom(x, y);   // 同步真实烟花音效（按位置映射左右声道）
    }

    applyQuality(q) {
      const ratio = Math.min(1, (q.fireworks || 1800) / 2200);
      this.geometry.setDrawRange(0, Math.round(this.N * ratio));
    }

    update(dt) {
      const now = performance.now();
      if (this.active && now < this.endAt) {
        this.timer -= dt;
        if (this.timer <= 0) {
          this._spawnRocket();
          this.timer = 0.12 + Math.random() * 0.16;
        }
      }

      // 火箭上升
      for (let r = this.rockets.length - 1; r >= 0; r--) {
        const ro = this.rockets[r];
        ro.x += ro.vx * dt * 60;
        ro.y += ro.vy * dt * 60;
        // 火箭尾迹
        const i = this._free();
        this.pos[i * 3] = ro.x; this.pos[i * 3 + 1] = ro.y; this.pos[i * 3 + 2] = ro.z;
        this.vel[i * 3] = 0; this.vel[i * 3 + 1] = -0.02; this.vel[i * 3 + 2] = 0;
        const c = COLORS[ro.color];
        this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
        this.maxLife[i] = 0.35; this.life[i] = 0.35; this.grav[i] = 0.005;

        if (ro.y >= ro.targetY) {
          this._explode(ro);
          this.rockets.splice(r, 1);
        }
      }

      // 爆炸粒子积分
      for (let i = 0; i < this.N; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
        this.vel[i * 3] *= 0.99;
        this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * 0.99 - this.grav[i];
        this.vel[i * 3 + 2] *= 0.99;
        this.pos[i * 3] += this.vel[i * 3] * dt * 60;
        this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt * 60;
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt * 60;
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.geometry.attributes.color.needsUpdate = true;

      if (global.document) {
        let alive = 0;
        for (let i = 0; i < this.N; i++) if (this.life[i] > 0) alive++;
        global.document.body.dataset.fwRocket = this.rockets.length;
        global.document.body.dataset.fwAlive = alive;
      }
    }
  }

  global.FireworkShow = FireworkShow;
})(window);
