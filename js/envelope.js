/* ============ 第一幕：复古奶油信封 + 火漆印章 ============ */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  const W = 2.3, H = 1.55;

  function paperTexture(base) {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d");
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(150,110,70,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 512, Math.random() * 512, 1.4, 1.4);
    }
    for (let i = 0; i < 50; i++) {
      g.strokeStyle = `rgba(170,130,90,${Math.random() * 0.06})`;
      g.beginPath();
      const y = Math.random() * 512;
      g.moveTo(0, y); g.lineTo(512, y + (Math.random() - 0.5) * 20);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }

  function triShape(points) {
    const s = new THREE.Shape();
    s.moveTo(points[0][0], points[0][1]);
    s.lineTo(points[1][0], points[1][1]);
    s.lineTo(points[2][0], points[2][1]);
    s.closePath();
    return s;
  }

  class Envelope {
    constructor(scene) {
      this.scene = scene;
      this.group = new THREE.Group();
      scene.add(this.group);

      this.openProgress = 0;
      this.targetOpen = 0;
      this.sealGlow = 0;
      this.visibleFade = 1;
      this._fading = false;
      this._mats = [];
      this.group.scale.setScalar(0.85);

      this._build();
    }

    _mat(color) {
      const m = new THREE.MeshBasicMaterial({ map: paperTexture(color), color: 0xffffff, transparent: true });
      this._mats.push(m);
      return m;
    }

    _build() {
      // 背板（薄厚度）
      const back = new THREE.Mesh(
        new THREE.BoxGeometry(W, H, 0.04),
        this._mat("#f4e9cf")
      );
      this.group.add(back);

      // 左三角
      const left = new THREE.Mesh(
        new THREE.ShapeGeometry(triShape([[-W / 2, H / 2], [-W / 2, -H / 2], [0, 0]])),
        this._mat("#ecdcbc")
      );
      left.position.z = 0.025;
      this.group.add(left);

      // 右三角
      const right = new THREE.Mesh(
        new THREE.ShapeGeometry(triShape([[W / 2, H / 2], [W / 2, -H / 2], [0, 0]])),
        this._mat("#ecdcbc")
      );
      right.position.z = 0.025;
      this.group.add(right);

      // 下翻盖
      const bottom = new THREE.Mesh(
        new THREE.ShapeGeometry(triShape([[-W / 2, -H / 2], [W / 2, -H / 2], [0, 0]])),
        this._mat("#e6d4b0")
      );
      bottom.position.z = 0.03;
      this.group.add(bottom);

      // 内部暖光（打开时透出）
      this.innerGlow = new THREE.Mesh(
        new THREE.PlaneGeometry(W * 0.9, H * 0.8),
        new THREE.MeshBasicMaterial({ color: 0xffe6b0, transparent: true, opacity: 0, depthWrite: false })
      );
      this.innerGlow.position.z = 0.02;
      this.group.add(this.innerGlow);

      // 上翻盖（绕顶边 pivot，可翻开）
      this.flapPivot = new THREE.Group();
      this.flapPivot.position.y = H / 2;
      this.group.add(this.flapPivot);
      const flap = new THREE.Mesh(
        new THREE.ShapeGeometry(triShape([[-W / 2, 0], [W / 2, 0], [0, -H / 2]])),
        this._mat("#f0e3c4")
      );
      flap.position.z = 0.045;
      this.flapPivot.add(flap);

      // 火漆印章
      const seal = new THREE.Group();
      const waxMat = new THREE.MeshStandardMaterial({ color: 0x7a2430, roughness: 0.55, metalness: 0.1, emissive: 0x5a1018, emissiveIntensity: 0 });
      this.sealWaxMat = waxMat;
      const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.05, 28), waxMat);
      wax.rotation.x = Math.PI / 2;
      seal.add(wax);

      const heartShape = new THREE.Shape();
      heartShape.moveTo(0, -0.07);
      heartShape.bezierCurveTo(-0.12, 0.02, -0.07, 0.12, 0, 0.05);
      heartShape.bezierCurveTo(0.07, 0.12, 0.12, 0.02, 0, -0.07);
      const heart = new THREE.Mesh(
        new THREE.ExtrudeGeometry(heartShape, { depth: 0.015, bevelEnabled: false }),
        new THREE.MeshStandardMaterial({ color: 0xeac995, roughness: 0.35, metalness: 0.5 })
      );
      heart.position.z = 0.025;
      seal.add(heart);

      seal.position.set(0, -0.05, 0.07);
      this.group.add(seal);
      this.seal = seal;

      // 柔和投影
      const shadowTex = (() => {
        const c = document.createElement("canvas");
        c.width = c.height = 256;
        const g = c.getContext("2d");
        const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128);
        gr.addColorStop(0, "rgba(20,10,25,0.5)");
        gr.addColorStop(1, "rgba(20,10,25,0)");
        g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
        return new THREE.CanvasTexture(c);
      })();
      this.shadow = new THREE.Sprite(new THREE.SpriteMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.4 }));
      this.shadow.scale.set(2.8, 0.9, 1);
      this.shadow.position.set(0, -H / 2 - 0.28, -0.3);
      this.group.add(this.shadow);
    }

    setOpen(v) { this.targetOpen = v ? 1 : 0; }
    startFade() { this._fading = true; }

    update(dt, elapsed) {
      // 已完全淡出且无打开目标：停止一切更新与遍历
      if (this.visibleFade <= 0.01 && this.targetOpen === 0) {
        this.group.visible = false;
        return;
      }
      const speed = 1 / 2.5;
      const diff = this.targetOpen - this.openProgress;
      if (Math.abs(diff) > 0.001) this.openProgress += Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
      this.openProgress = Math.max(0, Math.min(1, this.openProgress));

      this.flapPivot.rotation.x = -this.openProgress * 1.15;

      this.sealGlow += ((this.openProgress > 0.1 ? 1 : 0) - this.sealGlow) * Math.min(1, dt * 3);
      this.sealWaxMat.emissiveIntensity = this.sealGlow * 0.6;
      this.innerGlow.material.opacity = this.openProgress * 0.75;

      // 悬浮呼吸
      this.group.position.y = -0.55 + Math.sin(elapsed * 1.1) * 0.06;

      if (this._fading) this.visibleFade = Math.max(0, this.visibleFade - dt * 0.8);
      this.group.visible = this.visibleFade > 0.01;
      this.group.traverse((o) => {
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { m.transparent = true; m.opacity = this.visibleFade; });
        }
      });
    }
  }

  global.Envelope = Envelope;
})(window);
