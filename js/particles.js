/* ============ 背景氛围 + 贺卡迸发粒子 ============ */
(function (global) {
  "use strict";

  const THREE = global.THREE;

  /* ---- 纹理生成（本地 Canvas，无外部图片） ---- */
  function makeDotTexture(inner, outer) {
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

  function makeHeartTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.translate(32, 34);
    g.beginPath();
    g.moveTo(0, 10);
    g.bezierCurveTo(-22, -6, -14, -24, 0, -12);
    g.bezierCurveTo(14, -24, 22, -6, 0, 10);
    g.closePath();
    g.fillStyle = "rgba(255,255,255,1)";
    g.fill();
    return new THREE.CanvasTexture(c);
  }

  function makeRibbonTexture() {
    const c = document.createElement("canvas");
    c.width = 32; c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(10, 4, 12, 56);
    return new THREE.CanvasTexture(c);
  }

  function makeMeteorTexture() {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 32;
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 16, 128, 16);
    grd.addColorStop(0, "rgba(255,255,255,0)");
    grd.addColorStop(0.7, "rgba(255,235,245,0.8)");
    grd.addColorStop(1, "rgba(255,255,255,1)");
    g.fillStyle = grd;
    g.fillRect(0, 13, 128, 6);
    return new THREE.CanvasTexture(c);
  }

  /* ---- 通用爆发粒子池 ---- */
  class BurstPool {
    constructor(scene, count, texture, size, opts) {
      opts = opts || {};
      this.count = count;
      this.geo = new THREE.BufferGeometry();
      this.pos = new Float32Array(count * 3);
      this.col = new Float32Array(count * 3);
      this.vel = new Float32Array(count * 3);
      this.life = new Float32Array(count);
      this.maxLife = new Float32Array(count);
      this.gravity = opts.gravity != null ? opts.gravity : 0.006;
      this.drag = opts.drag != null ? opts.drag : 0.985;

      for (let i = 0; i < count; i++) {
        this.pos[i * 3 + 1] = -999;
        this.life[i] = 0;
      }
      this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      this.geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));

      this.mat = new THREE.PointsMaterial({
        size: size, map: texture, transparent: true, depthWrite: false,
        vertexColors: true, blending: THREE.AdditiveBlending, opacity: 1, sizeAttenuation: true,
      });
      this.points = new THREE.Points(this.geo, this.mat);
      this.points.frustumCulled = false;
      scene.add(this.points);
      this.cursor = 0;
    }

    spawn(center, palette, speed, life) {
      for (let n = 0; n < this.count * 0.6; n++) {
        const i = this.cursor; this.cursor = (this.cursor + 1) % this.count;
        this.pos[i * 3] = center.x;
        this.pos[i * 3 + 1] = center.y;
        this.pos[i * 3 + 2] = center.z;
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const s = speed * (0.4 + Math.random() * 0.9);
        this.vel[i * 3]     = Math.sin(phi) * Math.cos(theta) * s;
        this.vel[i * 3 + 1] = Math.cos(phi) * s + 0.015;
        this.vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * s;
        const c = palette[(Math.random() * palette.length) | 0];
        this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
        this.maxLife[i] = life * (0.7 + Math.random() * 0.6);
        this.life[i] = this.maxLife[i];
      }
    }

    dissipate() {
      for (let i = 0; i < this.count; i++) this.life[i] = Math.min(this.life[i], 0.5);
    }

    update(dt) {
      for (let i = 0; i < this.count; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
        this.vel[i * 3] *= this.drag;
        this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * this.drag - this.gravity;
        this.vel[i * 3 + 2] *= this.drag;
        this.pos[i * 3] += this.vel[i * 3] * dt * 60;
        this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt * 60;
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt * 60;
      }
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.color.needsUpdate = true;
    }
  }

  /* ---- 流星 ---- */
  class MeteorPool {
    constructor(scene, count) {
      this.count = count;
      this.geo = new THREE.BufferGeometry();
      this.pos = new Float32Array(count * 3);
      this.vel = new Float32Array(count * 3);
      this.life = new Float32Array(count);
      this.maxLife = new Float32Array(count);
      for (let i = 0; i < count; i++) { this.pos[i*3+1] = -999; this.life[i] = 0; }
      this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      this.mat = new THREE.PointsMaterial({
        size: 0.12, map: makeMeteorTexture(), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.9, sizeAttenuation: true,
      });
      this.points = new THREE.Points(this.geo, this.mat);
      this.points.frustumCulled = false;
      scene.add(this.points);
      this.timer = 2.5;
    }
    _spawn() {
      for (let i = 0; i < this.count; i++) {
        if (this.life[i] > 0) continue;
        this.pos[i*3] = (Math.random()-0.5)*14;
        this.pos[i*3+1] = 2.5 + Math.random()*2.5;
        this.pos[i*3+2] = -5 - Math.random()*4;
        this.vel[i*3] = -(0.10 + Math.random()*0.08);
        this.vel[i*3+1] = -(0.05 + Math.random()*0.04);
        this.vel[i*3+2] = 0;
        this.maxLife[i] = 0.9 + Math.random()*0.5;
        this.life[i] = this.maxLife[i];
        break;
      }
    }
    update(dt) {
      this.timer -= dt;
      if (this.timer <= 0) { this.timer = 4 + Math.random()*5; this._spawn(); }
      for (let i = 0; i < this.count; i++) {
        if (this.life[i] <= 0) continue;
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.pos[i*3+1] = -999; continue; }
        this.pos[i*3] += this.vel[i*3]*dt*60;
        this.pos[i*3+1] += this.vel[i*3+1]*dt*60;
      }
      this.geo.attributes.position.needsUpdate = true;
    }
  }

  class ParticleScene {
    constructor(scene) {
      this.scene = scene;
      this.q = null;

      // 配色：樱花粉 / 奶油白 / 香槟金 / 淡紫 / 玫瑰金
      this.palette = [
        { r: 0.96, g: 0.71, b: 0.78 },  // 樱花粉
        { r: 0.98, g: 0.94, b: 0.88 },  // 奶油白
        { r: 0.93, g: 0.78, b: 0.50 },  // 香槟金
        { r: 0.78, g: 0.72, b: 0.92 },  // 淡紫
        { r: 0.90, g: 0.62, b: 0.62 },  // 玫瑰金
      ];

      this._buildStars();
      this._buildSnow();
      this._buildBokeh();
      this._buildDust();
      this._buildHearts();
      this.meteors = new MeteorPool(scene, 6);

      this.starBurst = new BurstPool(scene, 260, makeDotTexture("rgba(255,246,220,1)", "rgba(217,184,120,0)"), 0.09, { gravity: 0.004, drag: 0.97 });
      this.heartBurst = new BurstPool(scene, 100, makeHeartTexture(), 0.16, { gravity: 0.005, drag: 0.98 });
      this.ribbonBurst = new BurstPool(scene, 120, makeRibbonTexture(), 0.12, { gravity: 0.007, drag: 0.985 });
      this.fireworkPool = new BurstPool(scene, 400, makeDotTexture("rgba(255,230,238,1)", "rgba(243,150,175,0)"), 0.08, { gravity: 0.002, drag: 0.96 });
      this.fireworkTimer = 2.5;
    }

    _buildStars() {
      const n = 1200;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const palette = [
        new THREE.Color(0.98, 0.94, 0.88),
        new THREE.Color(0.93, 0.78, 0.50),
        new THREE.Color(0.96, 0.71, 0.78),
        new THREE.Color(0.78, 0.72, 0.92),
      ];
      for (let i = 0; i < n; i++) {
        const r = 14 + Math.random() * 16;
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        pos[i*3]   = r * Math.sin(ph) * Math.cos(th);
        pos[i*3+1] = r * Math.cos(ph) * 0.6;
        pos[i*3+2] = r * Math.sin(ph) * Math.sin(th);
        const c = palette[(Math.random() * palette.length) | 0];
        col[i*3] = c.r; col[i*3+1] = c.g; col[i*3+2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.05, map: makeDotTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)"),
        transparent: true, depthWrite: false, vertexColors: true, opacity: 0.9,
      });
      this.stars = new THREE.Points(geo, mat);
      this.stars.frustumCulled = false;
      this.scene.add(this.stars);
    }

    _buildSnow() {
      const n = 220;
      const pos = new Float32Array(n * 3);
      this.snowSpeed = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        pos[i*3]   = (Math.random()-0.5)*16;
        pos[i*3+1] = (Math.random()-0.5)*10;
        pos[i*3+2] = (Math.random()-0.5)*10 - 2;
        this.snowSpeed[i] = 0.008 + Math.random()*0.016;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.035, map: makeDotTexture("rgba(255,240,246,0.9)", "rgba(255,255,255,0)"),
        transparent: true, depthWrite: false, opacity: 0.55,
      });
      this.snow = new THREE.Points(geo, mat);
      this.snow.frustumCulled = false;
      this.scene.add(this.snow);
    }

    _buildBokeh() {
      const texs = [
        makeDotTexture("rgba(217,184,120,0.55)", "rgba(217,184,120,0)"),
        makeDotTexture("rgba(243,180,200,0.5)", "rgba(243,180,200,0)"),
        makeDotTexture("rgba(186,172,224,0.45)", "rgba(186,172,224,0)"),
      ];
      this.bokeh = [];
      for (let i = 0; i < 20; i++) {
        const mat = new THREE.SpriteMaterial({ map: texs[i % 3], transparent: true, depthWrite: false, opacity: 0.32 });
        const s = new THREE.Sprite(mat);
        const scale = 0.8 + Math.random() * 2.4;
        s.scale.set(scale, scale, 1);
        s.position.set((Math.random()-0.5)*14, (Math.random()-0.5)*8, -4 - Math.random()*8);
        s.userData = { vx: (Math.random()-0.5)*0.008, vy: (Math.random()-0.5)*0.006, phase: Math.random()*6.28 };
        this.bokeh.push(s);
        this.scene.add(s);
      }
    }

    // 金色星尘：贺卡周围缓慢漂浮上浮
    _buildDust() {
      const n = 150;
      const pos = new Float32Array(n * 3);
      this.dustSpeed = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        pos[i*3]   = (Math.random()-0.5)*6;
        pos[i*3+1] = (Math.random()-0.5)*4;
        pos[i*3+2] = (Math.random()-0.5)*3;
        this.dustSpeed[i] = 0.004 + Math.random()*0.008;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.03, map: makeDotTexture("rgba(255,235,190,1)", "rgba(217,184,120,0)"),
        transparent: true, depthWrite: false, opacity: 0.7, blending: THREE.AdditiveBlending,
      });
      this.dust = new THREE.Points(geo, mat);
      this.dust.frustumCulled = false;
      this.scene.add(this.dust);
    }

    // 淡紫 / 暖粉 / 金色星云柔光团（替代扁平重复爱心）
    _buildHearts() {
      this.bgHearts = [];
      const nebulaTexs = [
        makeDotTexture("rgba(150,120,200,0.30)", "rgba(150,120,200,0)"),
        makeDotTexture("rgba(234,165,184,0.28)", "rgba(234,165,184,0)"),
        makeDotTexture("rgba(234,201,149,0.24)", "rgba(234,201,149,0)"),
      ];
      for (let i = 0; i < 7; i++) {
        const mat = new THREE.SpriteMaterial({ map: nebulaTexs[i % 3], transparent: true, depthWrite: false, opacity: 0.5 });
        const s = new THREE.Sprite(mat);
        const scale = 3.5 + Math.random() * 3.5;
        s.scale.set(scale, scale, 1);
        s.position.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 6, -5 - Math.random() * 5);
        s.userData = { vx: (Math.random() - 0.5) * 0.006, vy: (Math.random() - 0.5) * 0.004, phase: Math.random() * 6.28, scale };
        this.bgHearts.push(s);
        this.scene.add(s);
      }
    }

    burst(center) {
      this.starBurst.spawn(center, this.palette, 0.09, 1.8);
      this.heartBurst.spawn(center, [this.palette[0], this.palette[4], this.palette[1]], 0.07, 2.2);
      this.ribbonBurst.spawn(center, this.palette, 0.08, 2.0);
      this._spawnFirework(true);
    }

    dissipate() {
      this.starBurst.dissipate();
      this.heartBurst.dissipate();
      this.ribbonBurst.dissipate();
    }

    // 比耶彩蛋：连发多簇浪漫烟花
    celebrate() {
      this.fireworkShow(4);
    }

    // 高潮烟花秀：连发 count 簇香槟金 / 粉 / 淡紫烟花
    fireworkShow(count) {
      for (let k = 0; k < count; k++) {
        const center = new THREE.Vector3(
          (Math.random() - 0.5) * 10, 1.5 + Math.random() * 3, -6 - Math.random() * 4
        );
        this.fireworkPool.spawn(center, this.palette, 0.05, 1.6);
      }
    }

    _spawnFirework(bonus) {
      this.fireworkTimer -= bonus ? 0 : 1;
      if (bonus || this.fireworkTimer <= 0) {
        this.fireworkTimer = 3.5 + Math.random() * 4;
        const center = new THREE.Vector3(
          (Math.random() - 0.5) * 10, 1.5 + Math.random() * 3, -6 - Math.random() * 4
        );
        this.fireworkPool.spawn(center, this.palette, 0.05, 1.4);
      }
    }

    applyQuality(q) {
      this.q = q;
      // 低档位隐藏多余光斑 Sprite，减少 draw call
      const bokehN = Math.max(4, q.bokeh);
      this.bokeh.forEach((b, i) => { b.visible = i < bokehN; });
      const nebN = Math.max(3, Math.round(q.bokeh * 0.5));
      this.bgHearts.forEach((h, i) => { h.visible = i < nebN; });
    }

    update(dt, elapsed) {
      const q = this.q || { stars: 1, snow: 1, dust: 1 };
      // 低档位：雪 / 尘粒子隔帧更新，降低每帧 JS 循环负担
      const snowStep = q.snow < 1 ? 2 : 1;
      const dustStep = q.dust < 1 ? 2 : 1;

      if (this.stars) {
        this.stars.rotation.y += dt * 0.006;
        this.stars.material.opacity = 0.75 + Math.sin(elapsed * 0.8) * 0.15;
      }
      if (this.snow) {
        const p = this.snow.geometry.attributes.position;
        for (let i = 0; i < this.snowSpeed.length; i += snowStep) {
          let y = p.getY(i) - this.snowSpeed[i] * dt * 60;
          if (y < -5) y = 5;
          p.setY(i, y);
          p.setX(i, p.getX(i) + Math.sin(elapsed + i) * 0.0015);
        }
        p.needsUpdate = true;
      }
      if (this.dust) {
        const p = this.dust.geometry.attributes.position;
        for (let i = 0; i < this.dustSpeed.length; i += dustStep) {
          let y = p.getY(i) + this.dustSpeed[i] * dt * 60;
          if (y > 3) y = -3;
          p.setY(i, y);
          p.setX(i, p.getX(i) + Math.sin(elapsed * 0.7 + i) * 0.001);
        }
        p.needsUpdate = true;
      }
      this.bokeh.forEach((b) => {
        if (!b.visible) return;
        b.position.x += b.userData.vx * dt * 60;
        b.position.y += b.userData.vy * dt * 60;
        b.material.opacity = 0.22 + Math.sin(elapsed * 0.7 + b.userData.phase) * 0.12;
      });
      this.bgHearts.forEach((h) => {
        if (!h.visible) return;
        h.position.x += h.userData.vx * dt * 60;
        h.position.y += h.userData.vy * dt * 60;
        h.material.opacity = 0.32 + Math.sin(elapsed * 0.5 + h.userData.phase) * 0.12;
      });
      this.meteors.update(dt);
      this._spawnFirework(false);
      this.fireworkPool.update(dt);
      this.starBurst.update(dt);
      this.heartBurst.update(dt);
      this.ribbonBurst.update(dt);
    }
  }

  global.ParticleScene = ParticleScene;
})(window);
