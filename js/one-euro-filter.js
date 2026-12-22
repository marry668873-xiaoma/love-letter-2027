/* ============ One Euro Filter 自适应低延迟滤波 ============
 * 用于实时手势追踪：快速移动时提高截止频率（跟手），静止时降低（去抖）。
 * 参考：Casiez et al., "1€ Filter" (CHI 2012)。
 */
(function (global) {
  "use strict";

  function smoothingFactor(cutoff, dt) {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  }

  function exponentialSmoothing(a, prev, curr) {
    return a * curr + (1 - a) * prev;
  }

  class OneEuroFilter {
    constructor(minCutoff, beta, dCutoff) {
      this.minCutoff = minCutoff != null ? minCutoff : 1.0;
      this.beta = beta != null ? beta : 0.0;
      this.dCutoff = dCutoff != null ? dCutoff : 1.0;
      this.xPrev = null;
      this.dxPrev = 0;
      this.tPrev = null;
    }

    reset() {
      this.xPrev = null;
      this.dxPrev = 0;
      this.tPrev = null;
    }

    // value：输入值；t：时间戳（ms，与 performance.now() 一致）
    filter(value, t) {
      if (this.xPrev == null || this.tPrev == null) {
        this.xPrev = value;
        this.tPrev = t;
        return value;
      }
      const dt = (t - this.tPrev) / 1000;   // 秒
      if (dt <= 0) return this.xPrev;

      // 速度（低通）
      const dx = (value - this.xPrev) / dt;
      const aVel = smoothingFactor(this.dCutoff, dt);
      const dxHat = exponentialSmoothing(aVel, this.dxPrev, dx);

      // 截止频率随速度自适应：速度越快，截止越高（越跟手）
      const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
      const a = smoothingFactor(cutoff, dt);
      const xHat = exponentialSmoothing(a, this.xPrev, value);

      this.xPrev = xHat;
      this.dxPrev = dxHat;
      this.tPrev = t;
      return xHat;
    }
  }

  global.OneEuroFilter = OneEuroFilter;
})(window);
