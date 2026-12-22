/* ============ 摄像头 + MediaPipe Tasks Vision HandLandmarker（本地模型） ============ */
import { FilesetResolver, HandLandmarker } from "../libs/mediapipe/vision_bundle.mjs";

const WASM_PATH = "libs/mediapipe/wasm";
const MODEL_PATH = "libs/mediapipe/hand_landmarker.task";

// 三档灵敏度：蜷曲阈值 / 伸直阈值（手势触发统一采用固定稳定时长，见下方 STABLE_MS / REARM_MS）
export const SENS = {
  low:    { label: "低",   curl: 0.65, extend: 0.34 },
  normal: { label: "标准",  curl: 0.60, extend: 0.38 },
  high:   { label: "高",    curl: 0.55, extend: 0.42 },
};
const SENS_KEYS = Object.keys(SENS);

// 事件触发式手势：有效手势稳定 250ms 触发一次；持续保持不重复触发；
// 手势释放（变为其他手势 / 无手）并稳定 300ms 后才允许再次触发。
const STABLE_MS = 250;
const REARM_MS = 300;
const VALID_GESTURES = ["open", "point", "fist", "peace", "pinch"];

// 捏合识别（拇指尖 lm[4] — 食指尖 lm[8]，按手掌宽度归一化，消除距离/手掌大小影响）
// 迟滞阈值：距离 < PINCH_ENTER 进入捏合，距离 > PINCH_RELEASE 解除，中间区间保持上一状态
const PINCH_ENTER = 0.35;           // 两指距离 < 手掌宽度 35% → 进入捏合
const PINCH_RELEASE = 0.50;         // 两指距离 > 手掌宽度 50% → 解除捏合
const PINCH_APPROACH_START = 0.62;  // 距离 < 62% 开始产生「逐渐靠近」的连续视觉反馈
const PINCH_STABLE_MS = 130;        // 捏合稳定触发时长（100–150ms，比普通手势更快响应）

// 21 点骨骼连接（HandLandmarker 内部结构）
const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

// 四指关节链：[MCP, PIP, DIP, TIP]（食 / 中 / 无名 / 小）
const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];
const FINGER_NAMES = ["食指", "中指", "无名指", "小指"];

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// 关节夹角（度）：MCP-PIP-TIP，伸直接近 180，蜷曲明显变小
function angleAt(a, b, c) {
  const v1 = { x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - b.z };
  const v2 = { x: c.x - b.x, y: c.y - b.y, z: (c.z || 0) - b.z };
  const m1 = Math.hypot(v1.x, v1.y, v1.z);
  const m2 = Math.hypot(v2.x, v2.y, v2.z);
  if (m1 === 0 || m2 === 0) return 180;
  let cos = (v1.x * v2.x + v1.y * v2.y + v1.z * v2.z) / (m1 * m2);
  cos = clamp(cos, -1, 1);
  return Math.acos(cos) * 180 / Math.PI;
}

export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.video = null;
    this.stream = null;
    this.running = false;
    this.callbacks = {};

    this.confirmed = "none";      // 最近触发的有效手势（无手时保持）
    this.candidate = "none";      // 当前候选手势
    this.lastCandidate = "none";
    this.candidateSince = 0;
    this.bend = [0, 0, 0, 0];     // 四指弯曲度 0..1
    this.lastTiltYaw = 0;
    this.lastTiltPitch = 0;
    this.pinchActive = false;
    this._pinchReleaseGuardUntil = 0;   // 捏合松开后的释放保护时间戳（防止瞬间误判成张开手掌）
    this.thumbIdxDist = 1.0;            // 当前拇指-食指归一化距离（越小越近）
    this.pinchApproach = 0;             // 0..1 捏合接近进度（连续视觉反馈用）
    this.pinchFailReason = "—";         // 未触发捏合的具体原因（诊断用）

    // ---- 事件触发式状态机（一次性触发 + 释放重新武装） ----
    this._fired = false;          // 当前手势是否已触发
    this._firedGesture = null;    // 已触发的手势
    this._awaySince = 0;          // 手势释放起始时间戳（重新武装计时）

    // ---- 灵敏度与诊断 ----
    this.sensitivity = "high";
    this.palmDist = 0;            // 本帧掌心相对上一帧位移（归一化）
    this.confirmDelay = 0;        // 候选 → 最终触发耗时(ms)
    this.failReason = "—";
    this.lastPalm = null;
    this.locked = false;          // 由主控回传：动画 / 场景是否锁定手势

    // ---- 调试状态 ----
    this.modelState = "idle";      // idle | loading | ready | error
    this.fps = 0;
    this.handCount = 0;
    this.lastError = "";
    this.debugVisible = false;
    this._shooting = false;   // H 拍摄模式：隐藏面板与骨架，但识别继续
    this._frames = 0;
    this._fpsWindowStart = 0;
    this._lastTimestamp = 0;

    // ---- 推理性能：限频 / 串行 / 帧频统计 ----
    this.TARGET_INFER_FPS = 25;                       // 手势推理目标帧率（不必 60–80）
    this._inferring = false;                          // 上一帧推理未完成时不重复提交
    this._lastInferAt = 0;
    this._camFrames = 0;
    this._camFps = 0;
    this._camWindowStart = 0;
    this._camFpsTimer = null;
    this._camLastTotal = -1;
    this._lastResultMs = 0;                           // 最近一次推理耗时(ms)
    this._perfListeners = [];

    this._panel = null;
    this._skeletonCanvas = null;
    this._skCtx = null;
  }

  async start(videoEl, callbacks) {
    this.video = videoEl;
    this.callbacks = callbacks || {};
    this._buildDebugUI();
    this._bindHotkey();

    // 1. 摄像头
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this._fail("当前浏览器不支持摄像头调用（需要 HTTPS 或本地 localhost 环境）。");
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640, min: 320 }, height: { ideal: 480, min: 240 }, facingMode: "user", frameRate: { ideal: 30, max: 30 } },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
      this._startCamFpsMeter();
    } catch (e) {
      this._fail("摄像头开启失败：" + (e && e.message ? e.message : "权限被拒绝或设备被占用"));
      return;
    }

    // 2. 加载模型（先 GPU，失败回退 CPU）
    this.modelState = "loading";
    this._updateDebug();
    try {
      const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
      try {
        this.landmarker = await this._create(fileset, "GPU");
      } catch (gpuErr) {
        // GPU 不可用时静默回退 CPU（属正常降级，不计入报错）
        this.landmarker = await this._create(fileset, "CPU");
      }
      this.lastError = "";
      this.modelState = "ready";
    } catch (e) {
      this._fail("手势模型初始化失败：" + (e && e.message ? e.message : String(e)));
      return;
    }

    this.running = true;
    this._fpsWindowStart = performance.now();
    this._loop();
  }

  _create(fileset, delegate) {
    return HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: delegate },
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });
  }

  // ---- 串行 + 限频推理循环：推理帧率压到 25fps，上一帧未完成不重复提交 ----
  _loop() {
    if (!this.running) return;
    const now = performance.now();
    const interval = 1000 / this.TARGET_INFER_FPS;
    const ready = this.landmarker && this.video.readyState >= 2 && this.video.videoWidth > 0;
    if (ready && !this._inferring && now - this._lastInferAt >= interval) {
      this._inferring = true;
      this._lastInferAt = now;
      this._runInfer();
    }
    requestAnimationFrame(() => this._loop());
  }

  async _runInfer() {
    const t0 = performance.now();
    try {
      const now = performance.now();
      const ts = Math.max(now, this._lastTimestamp + 1); // VIDEO 模式时间戳严格递增
      this._lastTimestamp = ts;
      const res = await this.landmarker.detectForVideo(this.video, ts);
      this._lastResultMs = Math.round(performance.now() - t0);
      this._onResults(res);
      this._frames++;
      this._tickFps();
    } catch (e) {
      this.lastError = "推理错误：" + (e && e.message ? e.message : String(e));
      this.handCount = 0;
      this._updateDebug();
    }
    this._inferring = false;
  }

  // 摄像头实际帧频：按已解码总帧数统计（getVideoPlaybackQuality）。
  // requestVideoFrameCallback 在 <video> 被隐藏（display:none）时不会回调，导致 FPS 一直为 0；
  // 而 detectForVideo 仍正常读取解码帧，故改用解码帧计数，统计与推理无关、更可靠。
  _startCamFpsMeter() {
    const track = this.stream && this.stream.getVideoTracks()[0];
    this._camFrames = 0;
    this._camWindowStart = performance.now();
    this._camLastTotal = this.video.getVideoPlaybackQuality ? this.video.getVideoPlaybackQuality().totalVideoFrames : -1;
    this._camFpsTimer = setInterval(() => {
      if (!this.running) { clearInterval(this._camFpsTimer); return; }
      let total = -1;
      if (this.video.getVideoPlaybackQuality) {
        total = this.video.getVideoPlaybackQuality().totalVideoFrames;
      }
      if (total < 0) {
        // 不支持解码帧统计：回退到采集设置帧率
        if (!this._camFps && track && track.getSettings) {
          this._camFps = Math.round(track.getSettings().frameRate || 30);
          this._emitPerf();
        }
        return;
      }
      if (this._camLastTotal >= 0) {
        this._camFrames += Math.max(0, total - this._camLastTotal);
      }
      this._camLastTotal = total;
      const now = performance.now();
      if (now - this._camWindowStart >= 1000) {
        this._camFps = Math.round((this._camFrames * 1000) / (now - this._camWindowStart));
        this._camFrames = 0;
        this._camWindowStart = now;
        this._emitPerf();
      }
    }, 1000);
  }

  _emitPerf() {
    if (!this.callbacks.onPerf) return;
    this.callbacks.onPerf({
      inferFps: this.fps || 0,
      camFps: this._camFps,
      inferMs: this._lastResultMs,
      delayMs: this.confirmDelay,
      handCount: this.handCount,
    });
  }

  _tickFps() {
    const now = performance.now();
    if (now - this._fpsWindowStart >= 1000) {
      this.fps = Math.round((this._frames * 1000) / (now - this._fpsWindowStart));
      this._frames = 0;
      this._fpsWindowStart = now;
      this._updateDebug();
      this._emitPerf();
    }
  }

  // 掌心中心：腕 + 四指根的平均位置，比单用腕关节更稳定
  _palmCenter(lm) {
    const idx = [0, 5, 9, 13, 17];
    let x = 0, y = 0, z = 0;
    for (const i of idx) {
      x += lm[i].x; y += lm[i].y; z += (lm[i].z || 0);
    }
    return { x: x / idx.length, y: y / idx.length, z: z / idx.length };
  }

  // 综合：关节夹角 + 指尖到掌心距离（相对手掌尺度归一化），兼容左右手 / 倾斜 / 距离 / 角度
  _classify(lm) {
    const sens = SENS[this.sensitivity];
    const wrist = lm[0];
    // 手掌尺度基准：腕到中指根，消除远近与手掌大小影响
    const palmSize = dist(wrist, lm[9]) || 1e-6;
    const bend = [];

    FINGERS.forEach(([mcp, pip, dip, tip]) => {
      const q = dist(lm[tip], wrist) / palmSize;          // 指尖-腕 / 手掌尺度
      const theta = angleAt(lm[mcp], lm[pip], lm[tip]);  // PIP 夹角
      const bDist = clamp((1.55 - q) / (1.55 - 0.85), 0, 1);
      const bAng = clamp((150 - theta) / (150 - 70), 0, 1);
      bend.push(+(0.5 * bDist + 0.5 * bAng).toFixed(2));
    });

    // 拇指尖 — 食指尖距离（按手掌宽度归一化，越小越近），用于捏合优先判定 + 连续视觉反馈
    const thumbIdxDist = dist(lm[4], lm[8]) / palmSize;
    this.thumbIdxDist = thumbIdxDist;
    this.pinchApproach = clamp((PINCH_APPROACH_START - thumbIdxDist) / (PINCH_APPROACH_START - PINCH_ENTER), 0, 1);

    // 捏合优先级最高：带迟滞（<35% 进入 / >50% 解除），不限制其他三根手指的伸展或弯曲，
    // 因此「拇指食指捏合 + 其余手指自然伸展」不会再被判成「张开手掌」。兼容左右手 / 倾斜 / 侧面捏合。
    const pinch = this.pinchActive ? (thumbIdxDist < PINCH_RELEASE) : (thumbIdxDist < PINCH_ENTER);
    if (pinch) return { gesture: "pinch", bend, thumbIdxDist };

    const curled = bend.filter((b) => b > sens.curl).length;
    const extended = bend.filter((b) => b < sens.extend).length;

    // 比耶：食指、中指伸直，无名指、小指蜷曲；不限制拇指
    const peace = bend[0] < sens.extend && bend[1] < sens.extend && bend[2] > sens.curl && bend[3] > sens.curl;
    // 单独食指：食指伸直，中 / 无名 / 小指蜷曲（区别于握拳时食指也蜷曲）
    const point = bend[0] < sens.extend && bend[1] > sens.curl && bend[2] > sens.curl && bend[3] > sens.curl;

    let gesture = "other";
    if (point) gesture = "point";
    else if (curled >= 3) gesture = "fist";        // 至少三指明显蜷曲靠近掌心，不限制拇指
    else if (peace) gesture = "peace";
    else if (extended >= 3) gesture = "open";

    return { gesture, bend, thumbIdxDist };
  }

  _onResults(res) {
    const lms = (res && res.landmarks) || [];
    this.handCount = lms.length;
    this._drawSkeleton(lms);

    if (lms.length === 0) {
      // 未检测到手：不执行任何返回 / 关闭 / 重置 / 暂停操作，仅做释放判定
      this.candidate = "none";
      this.lastCandidate = "none";
      this.candidateSince = 0;
      this.bend = [0, 0, 0, 0];
      this.palmDist = 0;
      this.confirmDelay = 0;
      this.lastPalm = null;
      this.failReason = "未检测到手";
      this._updateTriggerState("none", performance.now());
      if (this.callbacks.onHandPresence) this.callbacks.onHandPresence(false);
      this._emitTracking(null, "none");
      this._emitStatus();
      this._updateDebug();
      return;
    }

    const lm = lms[0];
    if (this.callbacks.onHandPresence) this.callbacks.onHandPresence(true);

    const { gesture, bend } = this._classify(lm);
    this.bend = bend;
    this.candidate = gesture;

    // 捏合诊断：未触发捏合时的具体原因（供调试面板展示）
    const dPct = Math.round(this.thumbIdxDist * 100);
    if (gesture === "pinch") {
      this.pinchFailReason = this._fired && this._firedGesture === "pinch"
        ? "捏合已触发"
        : "已进入捏合，稳定确认中";
    } else if (this.thumbIdxDist < PINCH_ENTER) {
      this.pinchFailReason = "距离 " + dPct + "% 已达阈值，候选手势切换中";
    } else if (this.thumbIdxDist < PINCH_RELEASE) {
      this.pinchFailReason = "距离 " + dPct + "%（迟滞区，需 <" + Math.round(PINCH_ENTER * 100) + "% 首次进入）";
    } else {
      this.pinchFailReason = "两指距离 " + dPct + "%（<" + Math.round(PINCH_ENTER * 100) + "% 进入捏合）";
    }

    // 掌心位移（仅用于调试面板展示，不再用于翻页）
    const palm = this._palmCenter(lm);
    if (this.lastPalm) {
      this.palmDist = Math.hypot(palm.x - this.lastPalm.x, palm.y - this.lastPalm.y);
    } else {
      this.palmDist = 0;
    }
    this.lastPalm = palm;

    // 捏合结束（松开）时：设置释放保护时间，并通知主控复位聚焦
    const wasPinch = this.pinchActive;
    this.pinchActive = (gesture === "pinch");
    if (wasPinch && !this.pinchActive) {
      this._pinchReleaseGuardUntil = performance.now() + 400;   // 捏合松开瞬间不误判成张开手掌
      if (this.callbacks.onUnfocus) this.callbacks.onUnfocus();
    }

    const now = performance.now();
    // 稳定判定：候选手势连续不变才计入稳定时长
    if (gesture !== this.lastCandidate) {
      this.lastCandidate = gesture;
      this.candidateSince = now;
      this.failReason = "候选手势稳定中…";
    }
    // 事件触发式状态机（一次性触发 + 释放重新武装）
    this._updateTriggerState(gesture, now);

    // 手掌位置 → 贺卡倾角（仅作轻微视觉反馈，不用于翻页）
    const x = 1 - palm.x;
    const y = palm.y;
    const yaw = Math.max(-1, Math.min(1, (x - 0.5) * 2));
    const pitch = Math.max(-1, Math.min(1, (y - 0.5) * 2));
    this.lastTiltYaw += (yaw - this.lastTiltYaw) * 0.3;
    this.lastTiltPitch += (pitch - this.lastTiltPitch) * 0.3;
    if (this.callbacks.onTilt) this.callbacks.onTilt(this.lastTiltYaw, this.lastTiltPitch);

    this._emitTracking(lm, gesture);
    this._emitStatus();
    this._updateDebug();
  }

  // 实时追踪输出：食指指尖 / 掌心屏幕坐标（已镜像）、捏合 / 握拳持续状态
  // 供主控做「持续交互」（光点跟随、指向高亮、捏合放大、握拳蓄力），与一次性触发 onGesture 分离。
  _emitTracking(lm, gesture) {
    if (!this.callbacks.onTracking) return;
    if (!lm) {
      this.callbacks.onTracking({ hand: false, gesture: "none", finger: null, palm: null, pinch: false, fist: false, pinchRatio: 1, pinchApproach: 0 });
      return;
    }
    // 镜像：摄像头画面左右翻转，保证“手向右移 → 光点向右移”
    const fx = clamp(1 - lm[8].x, 0, 1);
    const fy = clamp(lm[8].y, 0, 1);
    const palm = this._palmCenter(lm);
    const px = clamp(1 - palm.x, 0, 1);
    const py = clamp(palm.y, 0, 1);
    this.callbacks.onTracking({
      hand: true,
      gesture,
      finger: { x: fx, y: fy },
      palm: { x: px, y: py },
      pinch: gesture === "pinch",
      fist: gesture === "fist",
      pinchRatio: this.thumbIdxDist,     // 拇指-食指归一化距离（越小越近）
      pinchApproach: this.pinchApproach, // 0..1 接近进度（连续视觉反馈）
    });
  }

  // 事件触发式手势状态机：
  // - 有效手势稳定 STABLE_MS 后触发一次 onGesture；
  // - 持续保持同一手势不重复触发；
  // - 手势释放（变为其他手势 / 无手）并稳定 REARM_MS 后才允许再次触发。
  _updateTriggerState(gesture, now) {
    const valid = VALID_GESTURES.includes(gesture);
    // 捏合稳定触发时长更短（100–150ms），响应更快
    const stableMs = gesture === "pinch" ? PINCH_STABLE_MS : STABLE_MS;
    // 捏合释放保护：刚松开捏合的一小段时间内抑制「张开手掌」触发，避免误判
    const guardOpen = gesture === "open" && this._pinchReleaseGuardUntil > 0 && now < this._pinchReleaseGuardUntil;

    if (!this._fired) {
      if (valid && !guardOpen && now - this.candidateSince >= stableMs) {
        this._fired = true;
        this._firedGesture = gesture;
        this.confirmed = gesture;
        this.confirmDelay = Math.round(now - this.candidateSince);
        this._awaySince = 0;
        this.failReason = "—";
        if (this.callbacks.onGesture) this.callbacks.onGesture(gesture);
      } else if (valid) {
        const remain = Math.max(0, Math.round(stableMs - (now - this.candidateSince)));
        this.failReason = "稳定中（还需 " + remain + "ms）";
      }
    } else {
      if (gesture === this._firedGesture) {
        this._awaySince = 0;
      } else {
        if (!this._awaySince) this._awaySince = now;
        if (now - this._awaySince >= REARM_MS) {
          this._fired = false;
          this._firedGesture = null;
          this._awaySince = 0;
          this.candidateSince = now;   // 重新武装后，新手势重新经历稳定时长
        }
      }
    }
  }

  // 场景切换时清空候选手势与触发缓存，避免上一场景手势影响下一场景
  resetTrigger() {
    this._fired = false;
    this._firedGesture = null;
    this._awaySince = 0;
    this.lastCandidate = "none";
    this.candidateSince = 0;
    this.confirmed = "none";
    this.failReason = "—";
    this._pinchReleaseGuardUntil = 0;
    this.pinchActive = false;
  }

  setSensitivity(level) {
    if (SENS[level]) this.sensitivity = level;
    this._updateDebug();
  }

  markLock(locked, reason) {
    this.locked = !!locked;
    if (reason) this.failReason = reason;
    this._updateDebug();
  }

  // 统一状态同步，避免右下角预览状态与左上角面板不一致
  _emitStatus() {
    if (!this.callbacks.onStatus) return;
    this.callbacks.onStatus({
      handCount: this.handCount,
      candidate: this.candidate,
      confirmed: this.confirmed,
      bend: this.bend,
      thumbIdxDist: this.thumbIdxDist,
      pinchApproach: this.pinchApproach,
    });
  }

  _gestureLabel(g) {
    return g === "open" ? "张开手掌" : g === "fist" ? "握拳" : g === "pinch" ? "捏合" : g === "peace" ? "比耶" : g === "point" ? "食指" : g === "other" ? "其他手势" : "未检测到手";
  }

  /* ---- 调试面板 + 骨架叠加 ---- */
  _buildDebugUI() {
    const wrap = this.video.parentElement;

    this._skeletonCanvas = document.createElement("canvas");
    this._skeletonCanvas.id = "skeleton-canvas";
    this._skeletonCanvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;transform:scaleX(-1);pointer-events:none;z-index:2;";
    wrap.appendChild(this._skeletonCanvas);
    this._skCtx = this._skeletonCanvas.getContext("2d");

    this._panel = document.createElement("div");
    this._panel.id = "tracker-debug";
    this._panel.style.cssText =
      "position:fixed;left:14px;top:14px;z-index:60;font-size:11px;line-height:1.7;color:#cdd8ef;" +
      "background:rgba(10,15,32,0.72);border:1px solid rgba(217,184,120,0.25);border-radius:12px;" +
      "padding:10px 14px;backdrop-filter:blur(8px);min-width:240px;";
    document.body.appendChild(this._panel);

    // 灵敏度切换按钮
    this._sensRow = document.createElement("div");
    this._sensRow.style.cssText = "margin:4px 0 2px;display:flex;gap:6px;";
    SENS_KEYS.forEach((k) => {
      const b = document.createElement("button");
      b.textContent = SENS[k].label;
      b.dataset.sens = k;
      b.style.cssText = "font-size:11px;padding:2px 10px;border-radius:8px;cursor:pointer;" +
        "border:1px solid rgba(217,184,120,0.35);background:transparent;color:#cdd8ef;";
      b.addEventListener("click", () => this.setSensitivity(k));
      this._sensRow.appendChild(b);
    });
    this._panel.appendChild(this._sensRow);

    this._applyDebugVisibility();
    this._updateDebug();
  }

  _bindHotkey() {
    this._onKey = (e) => {
      if (e.key === "d" || e.key === "D") {
        this.debugVisible = !this.debugVisible;
        this._applyDebugVisibility();
      }
    };
    addEventListener("keydown", this._onKey);
  }

  setShooting(hide) {
    this._shooting = !!hide;
    this._applyDebugVisibility();
  }

  _applyDebugVisibility() {
    const vis = this.debugVisible && !this._shooting;
    if (this._panel) this._panel.style.display = vis ? "" : "none";
    if (this._skeletonCanvas) this._skeletonCanvas.style.display = vis ? "" : "none";
  }

  _drawSkeleton(lms) {
    const ctx = this._skCtx;
    if (!ctx) return;
    const vw = this.video.videoWidth || 640;
    const vh = this.video.videoHeight || 480;
    if (this._skeletonCanvas.width !== vw) this._skeletonCanvas.width = vw;
    if (this._skeletonCanvas.height !== vh) this._skeletonCanvas.height = vh;
    ctx.clearRect(0, 0, vw, vh);

    lms.forEach((lm) => {
      // 连线
      ctx.strokeStyle = "rgba(233,211,163,0.85)";
      ctx.lineWidth = 3;
      CONNECTIONS.forEach(([aIdx, bIdx]) => {
        const a = lm[aIdx], b = lm[bIdx];
        if (!a || !b) return;
        ctx.beginPath();
        ctx.moveTo(a.x * vw, a.y * vh);
        ctx.lineTo(b.x * vw, b.y * vh);
        ctx.stroke();
      });
      // 关键点：蜷曲指偏粉，伸直指偏金
      lm.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p.x * vw, p.y * vh, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#f3c9d4";
        ctx.fill();
        ctx.strokeStyle = "#d9b878";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
    });
  }

  _updateDebug() {
    if (!this._panel) return;
    const modelText = {
      idle: "未启动",
      loading: "模型加载中…",
      ready: "模型已就绪",
      error: "模型加载失败",
    }[this.modelState];
    const err = this.lastError ? this.lastError : "—";
    const sens = SENS[this.sensitivity];

    const bendText = FINGER_NAMES.map((n, i) => {
      const v = Math.round((this.bend[i] || 0) * 100);
      return n + " " + v + "%";
    }).join("　");
    const distPct = Math.round(this.palmDist * 100);
    const lockText = this.locked ? "已锁定" : "可触发";

    this._panel.innerHTML =
      "<div>模型状态：<b style='color:#e8d3a3'>" + modelText + "</b></div>" +
      "<div>推理速率：<b style='color:#e8d3a3'>" + this.fps + " FPS</b>　摄像头：<b style='color:#e8d3a3'>" + this._camFps + " FPS</b>　手：<b style='color:#e8d3a3'>" + this.handCount + "</b> 只</div>" +
      "<div>单帧推理：<span style='color:#cdd8ef'>" + this._lastResultMs + " ms</span></div>" +
      "<div>手指弯曲：<span style='color:#cdd8ef'>" + bendText + "</span></div>" +
      "<div>当前手势：<b style='color:#e8d3a3'>" + this._gestureLabel(this.candidate) + "</b></div>" +
      "<div>最终触发：<b style='color:#9fe0b0'>" + this._gestureLabel(this.confirmed) + "</b></div>" +
      "<div>拇指食指距离：<b style='color:#e8d3a3'>" + Math.round(this.thumbIdxDist * 100) + "%</b>　捏合接近：<b style='color:#e8d3a3'>" + Math.round(this.pinchApproach * 100) + "%</b></div>" +
      "<div>捏合阈值：<span style='color:#cdd8ef'>&lt;" + Math.round(PINCH_ENTER * 100) + "% 进入 / &gt;" + Math.round(PINCH_RELEASE * 100) + "% 解除</span></div>" +
      "<div style='color:#9fe0b0'>捏合状态：" + this.pinchFailReason + "</div>" +
      "<div>掌心位移：<span style='color:#cdd8ef'>" + distPct + "%</span>　识别延迟：<span style='color:#cdd8ef'>" + this.confirmDelay + "ms</span></div>" +
      "<div>动画锁定：<b style='color:" + (this.locked ? "#e0a8a8" : "#9fe0b0") + "'>" + lockText + "</b></div>" +
      "<div style='color:#7f8db3'>灵敏度：" + sens.label + "　失败原因：" + this.failReason + "</div>" +
      "<div style='color:#e0a8a8;max-width:240px;word-break:break-word'>报错：" + err + "</div>" +
      "<div style='color:#7f8db3;margin-top:2px'>按 D 隐藏 / 显示调试信息</div>";

    // 高亮当前灵敏度按钮
    Array.from(this._sensRow.querySelectorAll("button")).forEach((b) => {
      const on = b.dataset.sens === this.sensitivity;
      b.style.background = on ? "rgba(217,184,120,0.28)" : "transparent";
      b.style.color = on ? "#e8d3a3" : "#cdd8ef";
    });
  }

  _fail(msg) {
    this.running = false;
    this.modelState = "error";
    this.lastError = msg;
    this._updateDebug();
    if (this.callbacks.onError) this.callbacks.onError(msg);
  }

  stop() {
    this.running = false;
    if (this._camFpsTimer) clearInterval(this._camFpsTimer);
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    if (this.landmarker && this.landmarker.close) this.landmarker.close();
    if (this._onKey) removeEventListener("keydown", this._onKey);
  }
}
