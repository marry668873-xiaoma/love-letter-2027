/* ============ 第三幕：沉浸式 3D 悬浮胶片回忆相册 ============ */
(function (global) {
  "use strict";
  const THREE = global.THREE;

  // 默认原版照片（12 张）；公众定制版通过 options.photos 传入自定义照片 URL 列表
  function defaultPhotoUrls() {
    const urls = [];
    for (let i = 1; i <= 12; i++) urls.push(`assets/photos/photo-${String(i).padStart(2, "0")}.jpg`);
    return urls;
  }
  const AUTO_INTERVAL = 3.5;      // 每张照片自动展示 3.5 秒（仅自动观看模式）
  const BORDER = 0.045;          // 奶油白细边框（约 4–8px 视觉）
  const MAIN_H = 1.9;            // 主照片高度（约屏高 50%）

  // 柔边投影纹理（本地 Canvas，无外部素材）
  function makeShadowTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    grd.addColorStop(0, "rgba(20,12,30,0.55)");
    grd.addColorStop(0.7, "rgba(20,12,30,0.28)");
    grd.addColorStop(1, "rgba(20,12,30,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }
  const SHADOW_TEX = makeShadowTexture();

  // 金色光环纹理（指尖指向照片时的柔和光晕）
  function makeRingTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(128, 128, 88, 128, 128, 128);
    grd.addColorStop(0, "rgba(234,201,149,0)");
    grd.addColorStop(0.70, "rgba(234,201,149,0)");
    grd.addColorStop(0.82, "rgba(255,224,160,0.95)");
    grd.addColorStop(0.92, "rgba(255,224,160,0.45)");
    grd.addColorStop(1, "rgba(255,224,160,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }
  const RING_TEX = makeRingTexture();

  // 按显示尺寸压缩纹理（保留原始照片文件不动；GPU 纹理不必用全分辨率）
  function compressTexture(tex, maxSide) {
    const img = tex.image;
    if (!img || !img.width || Math.max(img.width, img.height) <= maxSide) return tex;
    const c = document.createElement("canvas");
    const scale = maxSide / Math.max(img.width, img.height);
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    tex.dispose();
    return t;
  }

  function fit(aspect, baseH) {
    let pw, ph;
    if (aspect >= 1) { pw = baseH; ph = baseH / aspect; }
    else { ph = baseH; pw = baseH * aspect; }
    return { pw, ph };
  }

  function makeFrame(aspect) {
    const group = new THREE.Group();
    const { pw, ph } = fit(aspect, MAIN_H);
    // 柔边投影（悬浮立体感）
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(pw + 0.34, ph + 0.34),
      new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, opacity: 0.7, depthWrite: false })
    );
    shadow.position.set(0, -0.06, -0.03);
    group.add(shadow);
    // 香槟金细流光描边（边框外沿）
    const gold = new THREE.Mesh(
      new THREE.PlaneGeometry(pw + BORDER * 2 + 0.02, ph + BORDER * 2 + 0.02 + 0.07),
      new THREE.MeshBasicMaterial({ color: 0xeac995, transparent: true, opacity: 0.55 })
    );
    gold.position.z = -0.012;
    group.add(gold);
    // 细边框底板：仅四周留奶油白，底部多一点留白
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(pw + BORDER * 2, ph + BORDER * 2 + 0.07),
      new THREE.MeshBasicMaterial({ color: 0xf7efdd, transparent: true })
    );
    group.add(board);

    const holder = new THREE.Mesh(
      new THREE.PlaneGeometry(pw, ph),
      new THREE.MeshBasicMaterial({ color: 0x221a22, transparent: true })
    );
    holder.position.set(0, 0.035, 0.012);
    group.add(holder);
    group.userData.holder = holder;
    return group;
  }

  class Gallery {
    constructor(scene, options) {
      options = options || {};
      this.scene = scene;
      this.photos = (options.photos && options.photos.length) ? options.photos : defaultPhotoUrls();
      this.count = this.photos.length;
      this.group = new THREE.Group();
      this.scene.add(this.group);
      this.cards = [];
      this.index = 0;
      this.ready = false;
      this.dispersed = false;
      this.gathering = false;

      // 模式：auto（自动播放）/ interactive（Cover Flow 弧形 + 手掌连续控制 + 捏合抓取）
      this.mode = "auto";
      this.carousel = (this.count - 1) / 2;         // Cover Flow 当前渲染位置（浮点）
      this.carouselTarget = (this.count - 1) / 2;   // 目标位置（由主控手掌控制 / 吸附锁定）
      this.hoverIdx = -1;
      this.focusIdx = -1;
      this.pinchApproach = 0;       // 0..1 捏合接近进度（连续视觉反馈：浮起/放大/光晕/倾斜）
      this._snappedIdx = -1;      // 吸附拾取的当前照片（迟滞用，保留兼容）
      this.onFocus = null;    // 捏合放大回调(idx)
      this.onUnfocus = null;  // 张开手掌放回回调
      this._raycaster = new THREE.Raycaster();
      this._camera = null;

      this.autoTimer = 0;
      this.pauseTimer = 0;
      this.playing = true;
      this.switchHook = null;   // 切换回调（金色星尘拖尾）
      this.switchSfx = null;    // 切换音效回调（轻微快门声）
      this.onAutoEnd = null;    // 最后一张自动播完回调（进入浪漫彩蛋）
      this.layoutDirty = true;
      this._anisotropy = 4;

      this._load();
    }

    // 复用临时对象，避免每帧 new Vector3 造成 GC 压力
    static _tmpPos = new THREE.Vector3();
    static _tmpScale = new THREE.Vector3();

    setCamera(cam) { this._camera = cam; }

    setMode(mode) {
      if (mode === this.mode) return;
      this.mode = mode;
      if (mode === "interactive") {
        this.playing = false;
        this.hoverIdx = -1;
        this.focusIdx = -1;
        this.carousel = this.carouselTarget;
        this.layoutDirty = false;
      } else {
        this.hoverIdx = -1;
        this.focusIdx = -1;
        this.playing = true;
        this.autoTimer = 0;
        this.index = 0;
        this.layoutDirty = true;
      }
    }

    get focused() { return this.focusIdx >= 0; }

    _load() {
      const loader = new THREE.TextureLoader();
      for (let i = 0; i < this.count; i++) {
        const path = this.photos[i];
        const card = new THREE.Group();
        card.visible = false;
        card.userData = {
          idx: i, aspect: 0.75,
          target: new THREE.Vector3(), targetScale: 1, targetOpacity: 0,
          targetRy: 0, targetY: 0, targetBright: 1,
          basePos: new THREE.Vector3(), baseScale: 0.42, baseRy: 0, floatPhase: i * 0.9,
        };
        this.group.add(card);
        loader.load(path, (tex) => {
          tex = compressTexture(tex, 900);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this._anisotropy || 4;
          const aspect = tex.image.width / tex.image.height;
          card.userData.aspect = aspect;
          const frame = makeFrame(aspect);
          card.add(frame);
          const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
          frame.userData.holder.material = mat;
          const { pw, ph } = fit(aspect, MAIN_H);
          frame.userData.holder.geometry = new THREE.PlaneGeometry(pw, ph);
          // 预缓存材质引用，避免每帧 traverse 收集（含照片主体、描边、边框、阴影）
          const mats = [];
          frame.traverse((o) => {
            if (o.material) mats.push(o.material);
          });
          card.userData.mats = mats;
          // 金色光环 Sprite（指向高亮）
          const ring = new THREE.Sprite(new THREE.SpriteMaterial({
            map: RING_TEX, transparent: true, depthWrite: false, opacity: 0,
            blending: THREE.AdditiveBlending,
          }));
          ring.scale.set(pw * 1.5, ph * 1.5, 1);
          ring.position.set(0, 0.035, -0.03);
          ring.visible = false;
          card.add(ring);
          card.userData.ring = ring;
          card.userData.ringScale = { x: pw * 1.5, y: ph * 1.5 };
          // 拾取目标：照片本身
          card.userData.hitMesh = frame.userData.holder;
          frame.userData.holder.userData.cardIdx = i;
          card.visible = true;
          this.ready = true;
        }, undefined, () => {
          const frame = makeFrame(0.75);
          card.add(frame);
          card.visible = true;
        });
        this.cards.push(card);
      }
    }

    notifyManual() {
      // 手动切换照片后，重新计算 3.5 秒自动播放时间
      this.autoTimer = 0;
      this.playing = true;
    }

    next() { this.setIndex(this.index + 1); }
    prev() { this.setIndex(this.index - 1); }

    setIndex(i) {
      if (i === this.index) return;
      this.index = (i + this.count) % this.count;
      this.autoTimer = 0;   // 手动 / 自动切换后重新计时
      this.layoutDirty = true;
      if (this.switchHook) this.switchHook(this.index);
      if (this.switchSfx) this.switchSfx();
    }

    // 自动观看模式布局：单张主照片居中 + 左右邻照
    _layoutTargets() {
      const n = this.count;
      for (let k = 0; k < n; k++) {
        const rel = ((k - this.index) % n + n) % n;
        const card = this.cards[k];
        const u = card.userData;
        if (rel === 0) {
          u.target.set(0, 0.45, 0.2); u.targetScale = 1; u.targetOpacity = 1;
          u.targetRy = 0; u.targetY = 0; u.targetBright = 1;
        } else if (rel === 1) {
          u.target.set(1.72, 0.08, -0.9); u.targetScale = 0.62; u.targetOpacity = 0.72;
          u.targetRy = -0.16; u.targetY = 0.06; u.targetBright = 0.82;
        } else if (rel === n - 1) {
          u.target.set(-1.72, 0.08, -0.9); u.targetScale = 0.62; u.targetOpacity = 0.72;
          u.targetRy = 0.16; u.targetY = 0.06; u.targetBright = 0.82;
        } else {
          const side = rel <= n / 2 ? 1 : -1;
          const off = rel <= n / 2 ? rel : n - rel;
          u.target.set(side * (2.4 + off * 0.65), 0.3 * Math.sin(off * 1.3), -2.8 - off * 0.35);
          u.targetScale = 0.45; u.targetOpacity = 0.12; u.targetRy = side * 0.2;
          u.targetY = 0.2; u.targetBright = 0.6;
        }
      }
    }

    // 设置 Cover Flow 目标位置（浮点，0..11，由主控的手掌连续控制 / 吸附锁定驱动）
    setCarouselTarget(v) {
      this.carouselTarget = Math.max(0, Math.min(this.count - 1, v));
    }

    // 设置捏合接近进度（0..1，连续视觉反馈：中央照片浮起 / 放大 / 光晕 / 倾斜，由主控手势追踪驱动）
    setPinchApproach(v) {
      this.pinchApproach = Math.max(0, Math.min(1, v || 0));
    }

    // 捏合抓取当前屏幕中央的照片（无需精准瞄准），返回抓取的照片 idx（-1 表示失败）
    grab() {
      if (this.mode !== "interactive" || this.focusIdx >= 0) return -1;
      const idx = Math.round(this.carousel);
      if (idx < 0 || idx >= this.count) return -1;
      this.focusIdx = idx;
      this.hoverIdx = -1;
      return idx;
    }

    // 屏幕归一化坐标（-1..1）拾取照片，返回命中的照片索引（-1 无命中）
    pick(nx, ny) {
      if (!this._camera || this.mode !== "interactive" || this.focusIdx >= 0) return -1;
      this._raycaster.setFromCamera(new THREE.Vector2(nx, ny), this._camera);
      const meshes = [];
      for (const card of this.cards) {
        const m = card.userData.hitMesh;
        if (m && m.visible && m.parent && m.parent.parent && m.parent.parent.visible) meshes.push(m);
      }
      const hits = this._raycaster.intersectObjects(meshes, false);
      return hits.length ? hits[0].object.userData.cardIdx : -1;
    }

    // 智能吸附拾取：先 Raycaster 精确命中；未命中则吸附到最近照片中心（带迟滞，避免频繁跳动）
    snapPick(nx, ny) {
      if (!this._camera || this.mode !== "interactive" || this.focusIdx >= 0) return -1;
      const exact = this.pick(nx, ny);
      if (exact >= 0) { this._snappedIdx = exact; return exact; }
      // 感应范围较上一版扩大约 30%：进入 0.30 / 迟滞离开 0.39（NDC 距离），
      // 命中最近照片，避免在两照片之间来回跳；相邻照片间距约 0.6，两圈相接不重叠。
      const thresh = this._snappedIdx >= 0 ? 0.39 : 0.30;
      let best = -1, bestD = thresh;
      const v = Gallery._tmpPos;
      for (const card of this.cards) {
        if (!card.visible) continue;
        v.copy(card.position);
        v.project(this._camera);
        const dx = nx - v.x, dy = ny - v.y;
        const d = Math.hypot(dx, dy);
        if (d < bestD) { bestD = d; best = card.userData.idx; }
      }
      this._snappedIdx = best;
      return best;
    }

    setHover(idx) {
      if (this.hoverIdx === idx) return;
      this.hoverIdx = idx;
    }
    clearHover() { this.hoverIdx = -1; }

    // 返回指定照片当前世界位置（供星光粒子等）
    getCardPos(idx) {
      const card = this.cards[idx];
      return card ? card.position.clone() : null;
    }

    // 返回照片中心在屏幕上的归一化坐标（0..1，y 向下，供光点磁吸视觉偏移 / 进度环定位）
    getCardNdc(idx) {
      if (!this._camera) return null;
      const card = this.cards[idx];
      if (!card || !card.visible) return null;
      const v = Gallery._tmpPos.copy(card.position);
      v.project(this._camera);
      return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
    }

    // 捏合放大：选中照片飞向屏幕中央放大，其余后退虚化（锁定，不需持续捏合）
    focus(idx) {
      if (this.focusIdx === idx || idx < 0) return;
      this.focusIdx = idx;
      this.hoverIdx = -1;
      if (this.onFocus) this.onFocus(idx);
    }

    // 张开手掌放回：平滑飞回原位
    unfocus() {
      if (this.focusIdx < 0) return;
      this.focusIdx = -1;
      if (this.onUnfocus) this.onUnfocus();
    }

    reset() {
      this.gathering = false;
      this.dispersed = false;
      this.index = 0;
      this.autoTimer = 0;
      this.playing = true;
      this.hoverIdx = -1;
      this.focusIdx = -1;
      this.layoutDirty = true;
    }

    disperse() {
      this.dispersed = true;
      this.layoutDirty = false;
      this.hoverIdx = -1;
      this.focusIdx = -1;
      this.cards.forEach((c) => {
        const u = c.userData;
        u.target.set((Math.random() - 0.5) * 7, (Math.random() - 0.3) * 5, -3 - Math.random() * 3);
        u.targetOpacity = 0; u.targetScale = 0.3;
      });
    }

    gatherBack() {
      this.dispersed = false;
      this.gathering = true;
      this.layoutDirty = false;
      this.cards.forEach((c) => {
        const u = c.userData;
        u.target.set(0, 0, 1); u.targetOpacity = 0; u.targetScale = 0.2;
      });
    }

    // 最终定格：照片已彻底消散，隐藏整个照片场景（不再出现半透明照片环绕）
    hideAll() {
      this.gathering = false;
      this.dispersed = true;
      this.layoutDirty = false;
      this.playing = false;
      this.hoverIdx = -1;
      this.focusIdx = -1;
      this.cards.forEach((c) => {
        const u = c.userData;
        u.targetOpacity = 0;
        u.targetScale = 0.01;
      });
      this.group.visible = false;
    }

    /* ---- 彩蛋照片回忆蒙太奇 ---- */
    // 按幕设置照片布局：specs = [{ idx, x, y, z, scale, ry, opacity }]
    montageSet(specs) {
      this.mode = "montage";
      this.hoverIdx = -1;
      this.focusIdx = -1;
      this.dispersed = false;
      this.group.visible = true;
      this.cards.forEach((card) => {
        const u = card.userData;
        const s = specs.find((x) => x.idx === u.idx);
        if (s) {
          u.target.set(s.x, s.y, s.z);
          u.targetScale = s.scale;
          u.targetRy = s.ry || 0;
          u.targetOpacity = s.opacity != null ? s.opacity : 1;
          u.targetBright = 1;
          card.visible = true;
        } else {
          u.target.set(0, 0, -6);
          u.targetScale = 0.3;
          u.targetOpacity = 0;
        }
      });
    }

    // 12 张照片完整回忆照片墙（排版整齐、间距均匀、不遮挡）
    montageWall() {
      this.mode = "montage";
      this.hoverIdx = -1;
      this.focusIdx = -1;
      this.group.visible = true;
      const cols = 4, rows = Math.max(1, Math.ceil(this.count / 4));
      this.cards.forEach((card) => {
        const u = card.userData;
        const k = u.idx;
        const row = Math.floor(k / cols);
        const col = k % cols;
        const x = (col - 1.5) * 1.05;
        const y = (1 - row) * 0.62;
        const z = -0.4 - Math.abs(col - 1.5) * 0.18;
        u.target.set(x, y, z);
        u.targetScale = 0.32;
        u.targetRy = 0;
        u.targetOpacity = 1;
        u.targetBright = 1;
        card.visible = true;
      });
    }

    _updateMontage(dt, elapsed) {
      const ease = 3.5;
      const T = Gallery._tmpPos, S = Gallery._tmpScale;
      for (const card of this.cards) {
        const u = card.userData;
        if (!card.visible) continue;
        T.set(u.target.x, u.target.y, u.target.z);
        S.set(u.targetScale, u.targetScale, u.targetScale);
        card.position.lerp(T, Math.min(1, dt * ease));
        card.scale.lerp(S, Math.min(1, dt * ease));
        card.rotation.y += (u.targetRy - card.rotation.y) * Math.min(1, dt * ease);
        const mats = u.mats;
        if (mats) {
          mats.forEach((m) => {
            if ("opacity" in m) {
              m.transparent = true;
              m.opacity += (u.targetOpacity - m.opacity) * Math.min(1, dt * ease);
            }
            if (m.color && m.map) {
              const b = u.targetBright;
              m.color.setRGB(b, b, b);
            }
          });
        }
      }
    }

    applyQuality(q) {
      this._anisotropy = q.anisotropy || 4;
      // 已加载纹理按档位补设各向异性
      this.cards.forEach((c) => {
        const holder = c.userData.holder || (c.children[0] && c.children[0].userData && c.children[0].userData.holder);
        if (holder && holder.material && holder.material.map) holder.material.map.anisotropy = this._anisotropy;
      });
    }

    update(dt, elapsed) {
      if (this.mode === "montage") {
        this._updateMontage(dt, elapsed);
        return;
      }
      if (this.mode === "interactive") {
        this._updateCoverFlow(dt, elapsed);
        return;
      }

      // ---- 自动观看模式：每张 3.5s；最后一张播完触发 onAutoEnd ----
      if (!this.dispersed && this.ready && this.playing) {
        this.autoTimer += dt;
        if (this.autoTimer >= AUTO_INTERVAL) {
          this.autoTimer = 0;
          if (this.index >= this.count - 1) {
            this.playing = false;
            if (this.onAutoEnd) this.onAutoEnd();
          } else {
            this.setIndex(this.index + 1);
          }
        }
      }

      if (this.layoutDirty && !this.dispersed && !this.gathering) {
        this._layoutTargets();
        this.layoutDirty = false;
      }

      const ease = this.dispersed ? 5 : 3.5;
      const T = Gallery._tmpPos, S = Gallery._tmpScale;
      for (const card of this.cards) {
        const u = card.userData;
        // 弧形运动：主照片轻微上下呼吸悬浮，邻照幅度更小
        const floatAmp = u.targetScale >= 0.9 ? 0.06 : 0.03;
        const arcY = u.targetY + Math.sin(elapsed * 1.2 + u.idx) * floatAmp;
        T.set(u.target.x, arcY, u.target.z);
        S.set(u.targetScale, u.targetScale, u.targetScale);
        card.position.lerp(T, Math.min(1, dt * ease));
        card.scale.lerp(S, Math.min(1, dt * ease));
        card.rotation.y += (u.targetRy - card.rotation.y) * Math.min(1, dt * ease);
        card.rotation.z = u.targetY * 0.05;

        // 极远 / 即将隐藏的卡片跳过材质插值，减少每帧材质写入
        const mats = u.mats;
        if (!mats || u.targetOpacity < 0.12) continue;
        mats.forEach((m) => {
          if ("opacity" in m) {
            m.transparent = true;
            m.opacity += (u.targetOpacity - m.opacity) * Math.min(1, dt * ease);
          }
          if (m.color && m.map) {
            const b = u.targetBright;
            m.color.setRGB(b, b, b);
          }
        });
      }
    }

    // Cover Flow 弧形悬浮相册：carousel 浮点位置驱动，中心最大最清晰，两侧缩小 + 透视旋转 + 纵深
    _updateCoverFlow(dt, elapsed) {
      // 平滑缓动到目标位置（主控的手掌连续控制 / 吸附锁定驱动 carouselTarget）
      this.carousel += (this.carouselTarget - this.carousel) * Math.min(1, dt * 7);
      const c = this.carousel;
      const centerIdx = Math.round(c);
      const ease = 6;
      const T = Gallery._tmpPos, S = Gallery._tmpScale;

      for (const card of this.cards) {
        const u = card.userData;
        const rel = u.idx - c;          // 相对中心的偏移（浮点）
        const ar = Math.abs(rel);
        const sign = rel < 0 ? -1 : 1;
        const isFocus = this.focusIdx === u.idx;
        const otherDim = this.focusIdx >= 0 && !isFocus;

        let tx, ty, tz, ts, tRy, to;
        if (isFocus) {
          // 捏合抓取：飞向屏幕中央放大，主照片高清完整
          tx = 0; ty = 0.3; tz = 2.0; ts = 1.55; tRy = 0; to = 1;
        } else if (ar > 3.5) {
          // 远处照片淡出隐藏（同屏主要展示 5–7 张）
          tx = rel * 1.35; ty = -0.7; tz = -7; ts = 0.3; tRy = sign * 1.1; to = 0;
        } else {
          // Cover Flow 弧形：向两侧延伸 + 透视旋转 + 空间纵深
          tx = rel * 2.05;
          ty = 0.14 - ar * 0.07;
          tz = -ar * ar * 0.42;
          ts = 1.5 / (1 + ar * 0.5);   // 中心 1.5（约 60% 屏高）→ 两侧递减
          tRy = -rel * 0.17;           // 两侧朝内倾斜
          to = ar > 2.6 ? Math.max(0, 1 - (ar - 2.6) * 1.25) : 1;
          if (otherDim) { to *= 0.32; ts *= 0.82; tz -= 2.6; }   // 抓取时其余照片后退虚化
        }

        // 捏合接近的连续视觉反馈（仅中央照片）：随接近进度线性增强，无跳变
        // 浮起 + 放大（最大 1.15x）+ 金色光晕增强 + 轻微空间倾斜
        if (!isFocus && u.idx === centerIdx && this.pinchApproach > 0.001) {
          const p = this.pinchApproach;
          ty += p * 0.10;          // 向前上方浮起
          tz += p * 0.55;          // 向屏幕前浮出
          ts *= (1 + 0.15 * p);    // 放大至 1.15 倍
          tRy += p * 0.09;         // 轻微空间倾斜
        }

        T.set(tx, ty, tz);
        S.set(ts, ts, ts);
        card.position.lerp(T, Math.min(1, dt * ease));
        card.scale.lerp(S, Math.min(1, dt * ease));
        card.rotation.y += (tRy - card.rotation.y) * Math.min(1, dt * ease);
        card.rotation.z = 0;

        // 照片主体 + 边框 / 阴影统一透明度插值
        const mats = u.mats;
        if (mats) {
          mats.forEach((m) => {
            if ("opacity" in m) {
              m.transparent = true;
              m.opacity += (to - m.opacity) * Math.min(1, dt * ease);
            }
          });
        }

        // 中央照片柔和呼吸光效（未抓取时），捏合接近时金色光晕逐渐增强
        const ring = u.ring;
        if (ring) {
          const isCenter = !isFocus && u.idx === centerIdx;
          const glow = this.pinchApproach * 0.55;   // 捏合接近 → 香槟金光晕增强
          const targetOp = isCenter ? (0.32 + Math.sin(elapsed * 2.4) * 0.1 + glow) : 0;
          ring.material.opacity += (targetOp - ring.material.opacity) * Math.min(1, dt * 6);
          ring.visible = ring.material.opacity > 0.03;
          if (u.ringScale) {
            const grow = 1 + glow * 0.35;
            ring.scale.set(u.ringScale.x * grow, u.ringScale.y * grow, 1);
          }
        }
      }
    }
  }

  global.Gallery = Gallery;
})(window);
