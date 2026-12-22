/* ============ 跨年倒计时：3D 粒子点云数字（3 / 2 / 1） ============ */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  // 在离屏 canvas 上绘制字符，采样不透明像素得到点阵
  function samplePoints(ch) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = "#fff";
    g.font = "bold 92px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(ch, 64, 70);
    const data = g.getImageData(0, 0, 128, 128).data;
    const pts = [];
    for (let y = 0; y < 128; y += 2) {
      for (let x = 0; x < 128; x += 2) {
        if (data[(y * 128 + x) * 4 + 3] > 120) {
          pts.push([(x / 128 - 0.5) * 2.8, -(y / 128 - 0.5) * 2.8]);
        }
      }
    }
    return pts;
  }

  function glowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,246,220,1)");
    grd.addColorStop(0.4, "rgba(234,201,149,0.7)");
    grd.addColorStop(1, "rgba(234,165,184,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  class ParticleCountdown {
    constructor(scene) {
      this.scene = scene;
      this.count = 1500;
      this.pos = new Float32Array(this.count * 3);
      this.col = new Float32Array(this.count * 3);
      this.target = new Float32Array(this.count * 3);
      this.home = new Float32Array(this.count * 3);
      this.visible = false;
      this.opacity = 0;

      const gold = new THREE.Color(0xfff3df);
      const pink = new THREE.Color(0xeac995);
      for (let i = 0; i < this.count; i++) {
        // 初始散开
        this.pos[i * 3] = (Math.random() - 0.5) * 8;
        this.pos[i * 3 + 1] = (Math.random() - 0.5) * 6;
        this.pos[i * 3 + 2] = -2 - Math.random() * 3;
        const col = gold.clone().lerp(pink, Math.random() * 0.5);
        this.col[i * 3] = col.r; this.col[i * 3 + 1] = col.g; this.col[i * 3 + 2] = col.b;
      }

      this.geometry = new THREE.BufferGeometry();
      this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
      this.geometry.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
      this.material = new THREE.PointsMaterial({
        size: 0.11, map: glowTexture(), vertexColors: true, transparent: true,
        opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      });
      this.points = new THREE.Points(this.geometry, this.material);
      this.points.visible = false;
      this.scene.add(this.points);
    }

    show(ch) {
      const pts = samplePoints(ch);
      this.ptsCount = pts.length;
      if (!pts.length) return;
      for (let i = 0; i < this.count; i++) {
        const p = pts[i % pts.length];
        const jitter = 0.03;
        this.target[i * 3] = p[0] * 1.5 + (Math.random() - 0.5) * jitter;
        this.target[i * 3 + 1] = p[1] * 1.5 + (Math.random() - 0.5) * jitter;
        this.target[i * 3 + 2] = 0.4 + (Math.random() - 0.5) * 0.15;
      }
      this.visible = true;
      this.points.visible = true;
    }

    hide() {
      // 倒计时结束：彻底隐藏并归零透明度，避免残留数字粒子
      this.visible = false;
      this.opacity = 0;
      this.points.visible = false;
      this.material.opacity = 0;
    }

    applyQuality(q) {
      const ratio = Math.min(1, (q.countdown || 1200) / 1500);
      this.geometry.setDrawRange(0, Math.round(this.count * ratio));
    }

    update(dt, elapsed) {
      if (!this.visible) {
        this.points.visible = false;
        return;
      }
      this.points.visible = true;
      this.opacity += (1 - this.opacity) * Math.min(1, dt * 4.5);
      const ease = Math.min(1, dt * 4);
      for (let i = 0; i < this.count; i++) {
        this.pos[i * 3] += (this.target[i * 3] - this.pos[i * 3]) * ease;
        this.pos[i * 3 + 1] += (this.target[i * 3 + 1] - this.pos[i * 3 + 1]) * ease;
        this.pos[i * 3 + 2] += (this.target[i * 3 + 2] - this.pos[i * 3 + 2]) * ease;
      }
      this.geometry.attributes.position.needsUpdate = true;
      this.material.opacity = this.opacity * (0.85 + Math.sin(elapsed * 3) * 0.15);
      this.points.rotation.y = Math.sin(elapsed * 0.4) * 0.12;
    }
  }

  global.ParticleCountdown = ParticleCountdown;
})(window);
