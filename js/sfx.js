/* ============ 沉浸式立体音效系统 ============
 *
 * 每个重要画面变化绑定真实音效，事件驱动播放，与动画事件同步。
 * 音效文件保存在 assets/sfx/，缺失时静默跳过，不影响主体功能。
 *
 * 混音比例（相对响度，可后续微调）：
 *   信封拆封 25% / 照片快门 15% / 星光闪烁 20% / 空间穿越 20%
 *   心跳 25% / 倒计时 30% / 烟花升空 35% / 烟花绽放 45%
 * 烟花高潮期间背景音乐 80% → 55% 平滑 duck，结束后恢复。
 */
(function (global) {
  "use strict";

  // 音效资源清单：name -> 文件 / 基准音量 / 最长播放秒数（截断过长录音）
  const SFX_MAP = {
    envelope_open:      { files: ["assets/sfx/envelope-open.mp3"], vol: 0.25, max: 3.0 },
    envelope_paper:     { files: ["assets/sfx/envelope-paper.mp3"], vol: 0.20, max: 2.5 },
    envelope_sparkle:   { files: ["assets/sfx/magic-sparkle.mp3"], vol: 0.20, max: 2.5 },
    whoosh:             { files: ["assets/sfx/cinematic-whoosh.mp3"], vol: 0.20 },
    shutter:            { files: ["assets/sfx/shutter-1.mp3", "assets/sfx/shutter-2.mp3", "assets/sfx/shutter-3.mp3"], vol: 0.15 },
    starlight_disperse: { files: ["assets/sfx/fairy-dust.mp3"], vol: 0.20, max: 3.0 },
    starlight_rise:     { files: ["assets/sfx/starlight-rise.mp3"], vol: 0.20, max: 3.0 },
    crystal_chime:      { files: ["assets/sfx/crystal-chime.mp3"], vol: 0.20, max: 2.5 },
    heartbeat:          { files: ["assets/sfx/heartbeat.mp3"], vol: 0.25, max: 3.5 },
    letter_sparkle:     { files: ["assets/sfx/magic-sparkle.mp3"], vol: 0.15, max: 2.0 },
    countdown_chime:    { files: ["assets/sfx/countdown-chime.mp3"], vol: 0.30, max: 1.8 },
    firework_launch:    { files: ["assets/sfx/firework-launch.mp3"], vol: 0.35, max: 2.2 },
    firework_boom:      { files: ["assets/sfx/firework-explosion.mp3"], vol: 0.45, max: 4.0 },
    firework_crackle:   { files: ["assets/sfx/firework-crackling.mp3"], vol: 0.30, max: 3.0 },
    firework_finale:    { files: ["assets/sfx/fireworks-finale.mp3"], vol: 0.45, max: 5.0 },
    firework_energy:    { files: ["assets/sfx/firework-energy.mp3"], vol: 0.30, max: 3.0 },
  };

  class Sfx {
    constructor() {
      this.enabled = true;
      this.pool = {};          // file -> Audio[] 复用池
      this._ctx = null;        // Web Audio 上下文（立体声 pan 用）
      this._preload();
    }

    _preload() {
      // 提前创建 Audio 元素触发资源加载，避免首次播放延迟
      try {
        Object.keys(SFX_MAP).forEach((name) => {
          const def = SFX_MAP[name];
          const files = Array.isArray(def.files) ? def.files : [def.files];
          files.forEach((f) => {
            const a = new Audio(f);
            a.preload = "auto";
            a.volume = 0;
            const list = this.pool[f] || (this.pool[f] = []);
            list.push(a);
            a.addEventListener("error", () => { a.dataset.broken = "1"; });
          });
        });
      } catch (e) { /* 音效缺失静默降级 */ }
    }

    _ctxEnsure() {
      if (!this._ctx) {
        try {
          const AC = global.AudioContext || global.webkitAudioContext;
          if (AC) this._ctx = new AC();
        } catch (e) { this._ctx = null; }
      }
      return this._ctx;
    }

    // 播放指定音效；opts: { delay, vol, rate, pan }，pan ∈ [-1,1]
    play(name, opts) {
      if (!this.enabled) return;
      opts = opts || {};
      const def = SFX_MAP[name];
      if (!def) return;
      const files = Array.isArray(def.files) ? def.files : [def.files];
      const file = files[(Math.random() * files.length) | 0];
      const list = this.pool[file];
      if (!list) return;

      // 优先复用空闲元素，避免同帧大量 new Audio
      let a = null;
      for (let i = 0; i < list.length; i++) {
        if (list[i].dataset.broken) continue;
        if (list[i].ended || list[i].paused || list[i].currentTime === 0) { a = list[i]; break; }
      }
      if (!a) {
        a = new Audio(file);
        a.preload = "auto";
        a.addEventListener("error", () => { a.dataset.broken = "1"; });
        list.push(a);
      }

      const baseVol = def.vol || 0.3;
      const rate = opts.rate || 1;
      a.playbackRate = rate;
      a.volume = baseVol * (opts.vol || 1);

      // 倒计时钟声：3 / 2 / 1 音调逐级下沉，增强期待感
      if (name === "countdown_chime" && opts.variant) {
        a.playbackRate = opts.variant === "3" ? 1.0 : opts.variant === "2" ? 0.92 : 0.82;
      }

      const doPlay = () => {
        try {
          if (a.dataset.broken) return;
          a.currentTime = 0;
          const p = a.play();
          if (p && p.catch) p.catch(() => {});
          // 截断过长录音：播放到指定时长后暂停
          if (def.max > 0) {
            clearTimeout(a._stopTimer);
            a._stopTimer = setTimeout(() => { try { a.pause(); } catch (e) {} }, def.max * 1000);
          }
        } catch (e) {}
      };

      // 立体声左右声道（烟花位置映射，可选）
      const pan = typeof opts.pan === "number" ? Math.max(-1, Math.min(1, opts.pan)) : null;
      if (pan !== null) {
        this._applyPan(a, pan);
      }

      if (opts.delay) setTimeout(doPlay, opts.delay * 1000);
      else doPlay();
    }

    _applyPan(a, pan) {
      const ctx = this._ctxEnsure();
      if (!ctx || a.dataset.broken) return;
      try {
        if (!a._panNode) {
          const src = ctx.createMediaElementSource(a);
          const p = ctx.createStereoPanner();
          src.connect(p);
          p.connect(ctx.destination);
          a._panNode = p;
        }
        a._panNode.pan.value = pan;
      } catch (e) { /* 已连接则忽略 */ }
    }

    // 照片切换：随机播放一种快门声（2–3 种避免机械重复）
    shutter() {
      this.play("shutter");
    }

    toggle() {
      this.enabled = !this.enabled;
      return this.enabled;
    }

    // 烟花高潮：背景音乐 80% → 55% 平滑 duck，结束后恢复
    duckMusic(on) {
      const g = global.GreetingAudio;
      if (!g || !g.el) return;
      const target = on ? Math.min(0.55, g.volume * 0.6875) : g.volume;
      if (g._fade) g._fade(target, 1.0);
    }
  }

  global.Sfx = new Sfx();
})(window);
