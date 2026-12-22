/* ============ 背景音乐：用户自备音频（无损接入） ============
 *
 * 背景音乐为用户提供的音频文件（AAC，M4A 容器），从 MP4 源文件字节级
 * 无损提取，未做重编码，音质与播放速度保持不变。
 *
 * 接入文件：assets/music/special-person.m4a
 *   - 网页自动加载、循环播放，无需改动本文件；
 *   - 文件缺失时静默不播，不会回退到其他歌曲。
 *
 * 播放逻辑：
 *   - 点击“开启我们的回忆”后从歌曲开头播放；
 *   - 完整歌曲不裁剪；切换照片 / 开贺卡 / 触发彩蛋均不中断、不重播；
 *   - 播完自动循环；支持暂停 / 继续 / 音量调节；默认音量 80%；
 *   - 支持在网页内选择本地音频直接播放（本地处理，不上传）。
 */
(function (global) {
  "use strict";

  const MUSIC_PATH = "assets/music/special-person.m4a";
  const DEFAULT_VOLUME = 0.8;

  class GreetingAudio {
    constructor() {
      this.el = null;
      this.playing = false;
      this.available = false;     // 音频资源已可解码播放
      this.volume = DEFAULT_VOLUME;
      this._customUrl = null;     // 用户本地选择的音频 ObjectURL
      this._init();
    }

    _init() {
      try {
        this.el = new Audio(MUSIC_PATH);
        this.el.loop = true;
        this.el.volume = 0;
        this.el.preload = "auto";
        this.el.addEventListener("canplay", () => { this.available = true; });
        this.el.addEventListener("error", () => { this.available = false; });
      } catch (e) {
        this.available = false;
      }
    }

    get hasResource() { return this.available; }

    // 用户从本地选择 MP3：创建 ObjectURL 并切换音源（本地播放，不上传）
    setLocalFile(file) {
      if (!file) return false;
      if (!/audio|mp3|mpeg|mp4|wav|ogg|m4a/i.test(file.type) && !/\.(mp3|wav|ogg|m4a|m4a)$/i.test(file.name || "")) {
        return false;
      }
      if (this._customUrl) {
        try { URL.revokeObjectURL(this._customUrl); } catch (e) {}
      }
      this._customUrl = URL.createObjectURL(file);
      if (!this.el) this.el = new Audio();
      this.el.src = this._customUrl;
      this.el.loop = true;
      this.el.volume = 0;
      this.el.preload = "auto";
      const wasPlaying = this.playing;
      const loadAndPlay = () => {
        this.available = true;
        this.el.volume = 0;
        if (wasPlaying) {
          try {
            this.el.play().then(() => { this.playing = true; this._fade(this.volume, 1.0); }).catch(() => {});
          } catch (e) {}
        }
      };
      this.el.addEventListener("canplay", loadAndPlay, { once: true });
      try { this.el.load(); } catch (e) {}
      return true;
    }

    async start() {
      if (!this.el || !this.available) return false;
      try {
        await this.el.play();
        this.playing = true;
        this.el.volume = 0;
        this._fade(this.volume, 1.5);
        return true;
      } catch (e) {
        this.playing = false;
        return false;
      }
    }

    async stop() {
      if (!this.el || !this.playing) return;
      this._fade(0, 0.6);
      setTimeout(() => { try { this.el.pause(); } catch (e) {} }, 650);
      this.playing = false;
    }

    async toggle() {
      if (!this.available) return false;
      if (this.playing) { await this.stop(); return false; }
      await this.start(); return this.playing;
    }

    setVolume(v) {
      this.volume = Math.min(1, Math.max(0, v));
      if (this.el && this.playing) this.el.volume = this.volume;
    }

    // 场景过渡时的平滑音量：烟花高潮 80% → 55%，结束后恢复
    duck(on) {
      if (!this.el) return;
      this._fade(on ? Math.min(0.55, this.volume * 0.6875) : this.volume, 0.8);
    }

    _fade(target, dur) {
      if (!this.el) return;
      const from = this.el.volume;
      const t0 = performance.now();
      const step = () => {
        const t = Math.min(1, (performance.now() - t0) / (dur * 1000));
        this.el.volume = from + (target - from) * t;
        if (t < 1) requestAnimationFrame(step);
      };
      step();
    }
  }

  global.GreetingAudio = new GreetingAudio();
})(window);
