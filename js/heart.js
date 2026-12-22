/* ============ 第四幕：3D 粒子爱心（数学爱心曲线，粉金渐变） ============ */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  function glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,244,238,1)");
    gr.addColorStop(0.3, "rgba(242,196,196,0.7)");
    gr.addColorStop(1, "rgba(240,180,180,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  class ParticleHeart {
    constructor(scene) {
      this.scene = scene;
      this.morph = 0;
      this.targetMorph = 0;
      this.visible = false;
      this.fade = 1;
      this._boost = 0;           // 握拳惊喜时的一次性呼吸放大
      const count = Math.min(16000, Math.max(8000, Math.floor(12000)));
      this.count = count;

      this.home = new Float32Array(count * 3);
      this.scatter = new Float32Array(count * 3);
      this.pos = new Float32Array(count * 3);
      this.colors = new Float32Array(count * 3);
      this.delay = new Float32Array(count);

      const pink = new THREE.Color(0xc7657f);
      const gold = new THREE.Color(0xd9b26a);

      for (let i = 0; i < count; i++) {
        const t = Math.random() * Math.PI * 2;
        // 爱心曲线
        const hx = 16 * Math.pow(Math.sin(t), 3);
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const hz = (Math.random() - 0.5) * 1.4;
        // 多层内部粒子：内层 / 中层 / 表面三层，形成立体空间感的发光爱心
        const r = i % 4;
        const inner = r === 0 ? 0.22 + Math.random() * 0.38 : (r === 1 ? 0.55 + Math.random() * 0.35 : 1);
        const s = 0.10;   // 爱心适当缩小，保持完整轮廓
        this.home[i * 3] = hx * s * inner;
        this.home[i * 3 + 1] = hy * s * inner;
        this.home[i * 3 + 2] = hz * s * inner;

        // 散开到远处
        this.scatter[i * 3] = (Math.random() - 0.5) * 12;
        this.scatter[i * 3 + 1] = (Math.random() - 0.5) * 8;
        this.scatter[i * 3 + 2] = -4 - Math.random() * 6;

        const yMix = Math.max(0, Math.min(1, (hy + 17) / 34));
        const col = pink.clone().lerp(gold, yMix);
        this.colors[i * 3] = col.r;
        this.colors[i * 3 + 1] = col.g;
        this.colors[i * 3 + 2] = col.b;
        this.delay[i] = Math.random() * 0.35;
      }

      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      this.geometry.setAttribute("color", new THREE.BufferAttribute(this.colors, 3));

      this.material = new THREE.PointsMaterial({
        size: 0.055,
        map: glowTexture(),
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });

      this.points = new THREE.Points(this.geometry, this.material);
      this.points.visible = false;
      this.scene.add(this.points);
    }

    show() { this.visible = true; this.targetMorph = 1; this.points.visible = true; }
    hide() { this.targetMorph = 0; }
    setFade(v) { this.fade = Math.min(1, Math.max(0, v)); }
    // 握拳惊喜：爱心配合烟花做一次明显的呼吸放大
    breatheBoost() { this._boost = 1; }
    applyQuality(q) {
      const ratio = Math.min(1, (q.heart || 12000) / 12000);
      this.geometry.setDrawRange(0, Math.round(this.count * ratio));
    }

    update(dt, elapsed) {
      if (!this.visible && this.targetMorph === 0) { this.points.visible = false; return; }

      this.morph += (this.targetMorph - this.morph) * Math.min(1, dt * 1.4);
      const m = this.morph;

      for (let i = 0; i < this.count; i++) {
        const local = Math.max(0, Math.min(1, (m - this.delay[i]) / (1 - this.delay[i])));
        const e = local * local * (3 - 2 * local);
        this.pos[i * 3] = this.scatter[i * 3] + (this.home[i * 3] - this.scatter[i * 3]) * e;
        this.pos[i * 3 + 1] = this.scatter[i * 3 + 1] + (this.home[i * 3 + 1] - this.scatter[i * 3 + 1]) * e;
        this.pos[i * 3 + 2] = this.scatter[i * 3 + 2] + (this.home[i * 3 + 2] - this.scatter[i * 3 + 2]) * e;
      }
      this.geometry.attributes.position.needsUpdate = true;

      // 呼吸跳动 + 正面轻微摆动（握拳惊喜时额外放大一次）
      this._boost = Math.max(0, this._boost - dt * 0.5);
      const beat = 1 + Math.sin(elapsed * 2.2) * 0.05 + this._boost * 0.16;
      this.points.scale.setScalar(beat);
      this.points.rotation.y = Math.sin(elapsed * 0.3) * 0.25;
      this.points.position.y = 0.1;

      // 闪烁
      const flicker = 0.85 + Math.sin(elapsed * 3.1) * 0.15;
      this.material.opacity = m * 0.95 * flicker * this.fade;
      this.material.size = 0.055 * (1 + Math.sin(elapsed * 2.2) * 0.08);
    }
  }

  global.ParticleHeart = ParticleHeart;
})(window);
