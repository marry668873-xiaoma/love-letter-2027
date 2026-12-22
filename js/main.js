/* ============ 主控：六场景状态机 / 相机 / 交互 / UI / 音效 ============ */
import { HandTracker, SENS } from "./handtrack.js";

(function (global) {
  "use strict";
  const THREE = global.THREE;

  // 公众定制版配置（create.html 设置 window.__CUSTOM_CONFIG__）；原版无配置则用默认值
  const CUSTOM = (typeof global.__CUSTOM_CONFIG__ === "object" && global.__CUSTOM_CONFIG__) || null;

  // 七段相册字幕（逐字采用，按进度依次展示）
  const DEFAULT_SEGMENTS = [
    ["那时候的我们，", "还不知道会有后来的我们。"],
    ["不知不觉，", "相册里多了好多你的照片。"],
    ["好像也没做什么特别的事，", "只是一起吃了很多顿饭，", "走了很多段路。"],
    ["有些瞬间，", "拍下来的时候并没有觉得多珍贵。"],
    ["直到今天重新翻开相册，", "才发现那些普普通通的日子，", "已经变成了舍不得删除的回忆。"],
    ["一不小心，", "我们竟然陪着彼此长大了。"],
    ["很庆幸，长大以后，", "身边的人依然是你。"],
  ];
  const SEGMENTS = (CUSTOM && CUSTOM.segments && CUSTOM.segments.length) ? CUSTOM.segments : DEFAULT_SEGMENTS;

  // 12 张照片的浪漫文案（手势互动模式捏合放大后显示）
  const DEFAULT_CAPTIONS = [
    "第一张合照，我们都还有点害羞。",
    "你笑起来的样子，是我最喜欢的风景。",
    "那天风很大，可我只记得你。",
    "一起吃过的饭，都有特别的味道。",
    "普通的日子，因为有你在才珍贵。",
    "路很远，但牵着你的手就不累。",
    "拍下这张的时候，没想过会走这么久。",
    "后来相册里，到处都是你的身影。",
    "原来不知不觉，已经陪你这么久了。",
    "谢谢你，一直在我身边。",
    "以后也要这样，一直一直在一起。",
    "最好的时光，是和你一起。",
  ];
  const PHOTO_CAPTIONS = (CUSTOM && CUSTOM.captions && CUSTOM.captions.length) ? CUSTOM.captions : DEFAULT_CAPTIONS;

  // 六场景状态机
  const STATE = {
    INTRO: "INTRO",       // 初始信封：只识别张开手掌
    OPENING: "OPENING",   // 信封开启过渡：忽略全部手势
    ALBUM: "ALBUM",       // 照片自动播放：只识别食指 / 比耶
    FINALE: "FINALE",     // 浪漫彩蛋播放：忽略全部手势
    ENDING: "ENDING",     // 最终祝福定格：只识别握拳
    FIREWORK: "FIREWORK", // 额外烟花惊喜：忽略全部手势
  };

  const HINTS = {
    INTRO: "张开手掌 · 开启我们的回忆",
    OPENING: "",
    ALBUM_AUTO: "回忆自动播放中，松开手静静看",
    ALBUM_INTERACTIVE: "移动手掌 · 滑动相册　｜　两指捏合 · 抓取照片　｜　比耶 · 解锁惊喜",
    FINALE: "",
    ENDING_AUTO: "",
    ENDING_INTERACTIVE: "握拳收集星光，张开手掌释放烟花",
    FIREWORK: "",
  };

  // 高潮情书告白五段（逐段浮现，停留秒数）
  // 高潮告白五幕（文字 + 照片同步，电影感回忆蒙太奇）
  const DEFAULT_LETTER = [
    { lines: ["2021年，在开封遇见你的时候。"], dur: 3 },
    { lines: ["我也没想到，", "往后的这么多年，", "照片里一直都有你。"], dur: 4 },
    { lines: ["一不小心，", "我们竟然陪着彼此长大了。"], dur: 4 },
    { lines: ["很庆幸，长大以后，", "身边的人依然是你。"], dur: 4 },
    { lines: ["如果时间可以倒退到2021年，", "我还是会想认识你。"], dur: 5 },
  ];
  const LETTER = (CUSTOM && CUSTOM.letter && CUSTOM.letter.length) ? CUSTOM.letter : DEFAULT_LETTER;

  // 五幕照片布局（idx 对应 photo-XX 的 0-based 序号，不按年份、不标注年份）
  const DEFAULT_MONTAGE_SCENES = [
    // 第一幕：1 张合照浮现放大
    [{ idx: 0, x: 0, y: 0.15, z: 0.6, scale: 1.05, ry: 0 }],
    // 第二幕：3 张左右中拼贴
    [
      { idx: 1, x: -1.45, y: 0.12, z: -0.2, scale: 0.72, ry: 0.22 },
      { idx: 2, x: 0, y: 0.42, z: 0.2, scale: 0.82, ry: 0 },
      { idx: 3, x: 1.45, y: 0.12, z: -0.2, scale: 0.72, ry: -0.22 },
    ],
    // 第三幕：2 张双画面
    [
      { idx: 4, x: -0.85, y: 0.1, z: 0, scale: 0.8, ry: 0.14 },
      { idx: 5, x: 0.85, y: 0.1, z: 0, scale: 0.8, ry: -0.14 },
    ],
    // 第四幕：1 张清晰主图（背景模糊版由 CSS 层叠加）
    [{ idx: 6, x: 0, y: 0.22, z: 0.7, scale: 1.15, ry: 0 }],
    // 第五幕：剩余 5 张散落浮现（中段转完整照片墙）
    [
      { idx: 7, x: -1.2, y: 0.3, z: -0.5, scale: 0.5, ry: 0.1 },
      { idx: 8, x: -0.4, y: 0.5, z: -0.2, scale: 0.55, ry: -0.05 },
      { idx: 9, x: 0.4, y: 0.2, z: -0.3, scale: 0.5, ry: 0.08 },
      { idx: 10, x: 1.1, y: 0.45, z: -0.4, scale: 0.52, ry: -0.1 },
      { idx: 11, x: 0, y: -0.3, z: -0.1, scale: 0.55, ry: 0 },
    ],
  ];

  // 五幕蒙太奇布局：公众定制版照片数不足 12 时按比例循环映射，避免越界 / 留空
  function montageScenes() {
    const n = gallery ? gallery.count : 12;
    if (n >= 12) return DEFAULT_MONTAGE_SCENES;
    const pick = (i) => i % n;
    return [
      [{ idx: pick(0), x: 0, y: 0.15, z: 0.6, scale: 1.05, ry: 0 }],
      [
        { idx: pick(1), x: -1.45, y: 0.12, z: -0.2, scale: 0.72, ry: 0.22 },
        { idx: pick(2), x: 0, y: 0.42, z: 0.2, scale: 0.82, ry: 0 },
        { idx: pick(3), x: 1.45, y: 0.12, z: -0.2, scale: 0.72, ry: -0.22 },
      ],
      [
        { idx: pick(4), x: -0.85, y: 0.1, z: 0, scale: 0.8, ry: 0.14 },
        { idx: pick(5), x: 0.85, y: 0.1, z: 0, scale: 0.8, ry: -0.14 },
      ],
      [{ idx: pick(6), x: 0, y: 0.22, z: 0.7, scale: 1.15, ry: 0 }],
      [
        { idx: pick(7), x: -1.2, y: 0.3, z: -0.5, scale: 0.5, ry: 0.1 },
        { idx: pick(8), x: -0.4, y: 0.5, z: -0.2, scale: 0.55, ry: -0.05 },
        { idx: pick(9), x: 0.4, y: 0.2, z: -0.3, scale: 0.5, ry: 0.08 },
        { idx: pick(10), x: 1.1, y: 0.45, z: -0.4, scale: 0.52, ry: -0.1 },
        { idx: pick(11), x: 0, y: -0.3, z: -0.1, scale: 0.55, ry: 0 },
      ],
    ];
  }

  let scene, camera, renderer, clock;
  let particles, envelope, gallery, heart, tracker, countdown, fireworks, sfx, pointer;
  let state = STATE.INTRO;
  let mode = "auto";             // auto（自动观看）| interactive（手势互动）
  let transition = 0;            // 开信过渡计时
  let finaleTime = 0;
  let finaleStage = 0;
  let letterIdx = 0;
  let letterSub = 0;
  let montageWallShown = false;   // 第五幕中段是否已转照片墙
  let curCount = "";
  let fireworkTime = 0;          // 握拳额外烟花计时
  let cameraTarget = new THREE.Vector3(0, 0.2, 4.6);
  let cameraLook = new THREE.Vector3(0, 0, 0);
  let camTargetTmp = new THREE.Vector3();
  let pureMode = false;

  // ---- 手势实时追踪状态（交互模式）----
  let lastFingerNdc = { x: 0, y: 0 };   // 食指指尖 NDC 坐标
  let lastPalmNdc = { x: 0, y: 0 };     // 掌心 NDC 坐标
  let fistCharging = false;             // 是否正在握拳蓄力
  let fistChargeStart = 0;              // 蓄力起始时间戳
  let noHandSince = 0;                  // 最近一次丢失手的起始时间戳（150ms 保留光点）
  let mouseSim = false;                 // 鼠标模拟食指追踪测试模式（M 键切换）

  // ---- Cover Flow 手掌连续位置控制（隔空操控相册）----
  const CAROUSEL_SENS = 7;          // 灵敏度：掌心横向移动约 1/7 屏宽切换一张
  const CAROUSEL_DEADZONE = 0.012;  // 轻微抖动死区（0..1 屏幕宽比例）
  const CAROUSEL_STOP_VEL = 0.05;   // 视为停止的速度阈值（每秒屏幕宽比例）
  const CAROUSEL_STILL_MS = 220;    // 停止多久后吸附到最近照片并锁定
  let palmRefX = null;              // 掌心初始参考点（0..1 屏幕 x）
  let palmRefCarousel = 6;        // 参考点对应的相册位置
  let lastPalmX = null;             // 上一帧掌心 x
  let lastPalmT = 0;                // 上一帧时间戳
  let palmVel = 0;                  // 平滑后的掌心速度
  let stillMs = 0;                  // 停止累计时长
  let carouselLocked = false;       // 是否已吸附锁定
  let pinchApproach = 0;            // 当前捏合接近进度 0..1（连续视觉反馈）
  let lastPinchSparkleT = 0;        // 金色星光粒子发射节流时间戳

  /* ---------- 三档画质（默认均衡；低帧自动降级，不降主照片 / 文字清晰度） ---------- */
  const QUALITY = {
    low:     { key: "low",     label: "流畅", pixelRatio: 1.0,                   aa: false, stars: 0.5, snow: 0.5, bokeh: 8,  dust: 0.6, heart: 8000,  fireworks: 1400, countdown: 1000, anisotropy: 2 },
    balanced:{ key: "balanced",label: "均衡", pixelRatio: 1.25,                  aa: true,  stars: 1.0, snow: 1.0, bokeh: 14, dust: 1.0, heart: 12000, fireworks: 1800, countdown: 1200, anisotropy: 4 },
    high:    { key: "high",    label: "高清", pixelRatio: 1.5,                   aa: true,  stars: 1.0, snow: 1.0, bokeh: 20, dust: 1.0, heart: 16000, fireworks: 2200, countdown: 1500, anisotropy: 4 },
  };
  let qualityKey = "balanced";
  const quality = () => QUALITY[qualityKey];

  // 性能采集
  const perf = {
    renderFps: 0, inferFps: 0, camFps: 0, inferMs: 0,
    calls: 0, triangles: 0, points: 0, auto: false,
    _rFrames: 0, _rStart: 0, _lowStreak: 0,
  };

  const dom = {
    stage: document.getElementById("stage"),
    intro: document.getElementById("intro"),
    startBtn: document.getElementById("btn-start"),
    watchBtn: document.getElementById("btn-watch"),
    caption: document.getElementById("caption"),
    captionLine: document.getElementById("caption-line"),
    finale: document.getElementById("finale"),
    heartText: document.getElementById("finale-heart-text"),
    finaleText: document.getElementById("finale-text"),
    montageBg: document.getElementById("montage-bg"),
    finaleYear: document.getElementById("finale-year"),
    finaleWish: document.getElementById("finale-wish"),
    hint: document.getElementById("hint"),
    toolbar: document.getElementById("toolbar"),
    musicBtn: document.getElementById("btn-music"),
    pickMusicBtn: document.getElementById("btn-pick-music"),
    fileMusic: document.getElementById("file-music"),
    sfxBtn: document.getElementById("btn-sfx"),
    volSlider: document.getElementById("vol-slider"),
    fullBtn: document.getElementById("btn-fullscreen"),
    restartBtn: document.getElementById("btn-restart"),
    camBtn: document.getElementById("btn-cam"),
    camWrap: document.getElementById("cam-wrap"),
    camVideo: document.getElementById("cam-video"),
    camStatus: document.getElementById("cam-status"),
    errorBox: document.getElementById("error-box"),
    perfPanel: document.getElementById("perf-panel"),
    qualityRow: document.getElementById("quality-row"),
  };

  /* ---------- 初始化 ---------- */
  function initThree() {
    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x080b20, 10, 30);

    camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 100);
    camera.position.copy(cameraTarget);
    camera.lookAt(cameraLook);

    const q = quality();
    renderer = new THREE.WebGLRenderer({ antialias: q.aa, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(q.pixelRatio, 1.5));
    renderer.setSize(innerWidth, innerHeight);
    renderer.setClearColor(0x000000, 0);
    dom.stage.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0x3a3458, 0.9));
    const key = new THREE.DirectionalLight(0xfff0e6, 0.8);
    key.position.set(3, 4, 5);
    scene.add(key);
    const pink = new THREE.PointLight(0xeaa5b8, 0.5, 20);
    pink.position.set(-4, 1, 3);
    scene.add(pink);
    const lavender = new THREE.PointLight(0xc9b8ec, 0.4, 20);
    lavender.position.set(4, 2, 2);
    scene.add(lavender);
    const gold = new THREE.PointLight(0xeac995, 0.35, 20);
    gold.position.set(0, 2, 4);
    scene.add(gold);

    particles = new ParticleScene(scene);
    envelope = new Envelope(scene);
    gallery = new Gallery(scene, { photos: (CUSTOM && CUSTOM.photos && CUSTOM.photos.length) ? CUSTOM.photos : null });
    heart = new ParticleHeart(scene);
    countdown = new ParticleCountdown(scene);
    fireworks = new FireworkShow(scene);
    pointer = new PointerSystem(scene);
    pointer.setCamera(camera);
    gallery.setCamera(camera);
    sfx = global.Sfx || null;
    gallery.group.visible = false;

    // 套用默认（均衡）画质档位
    const q0 = quality();
    particles.applyQuality(q0);
    gallery.applyQuality(q0);
    if (heart.applyQuality) heart.applyQuality(q0);
    if (countdown.applyQuality) countdown.applyQuality(q0);
    if (fireworks.applyQuality) fireworks.applyQuality(q0);

    // 照片切换：金色星尘拖尾 + 轻微快门音效
    gallery.switchHook = () => {
      particles.burst(new THREE.Vector3(0, 0, 0.3));
    };
    gallery.switchSfx = () => {
      if (sfx) sfx.shutter();
    };
    // 最后一张自动播放结束 → 进入浪漫彩蛋（不循环）
    gallery.onAutoEnd = () => {
      enterFinale();
    };

    // 烟花音效事件钩子：升空 / 绽放与画面事件同步，按烟花位置映射左右声道
    fireworks.onLaunch = () => { if (sfx) sfx.play("firework_launch"); };
    fireworks.onBoom = (x) => {
      if (!sfx) return;
      sfx.play("firework_boom", { pan: Math.max(-1, Math.min(1, x / 6)) });
    };

    clock = new THREE.Clock();

    addEventListener("resize", onResize);
  }

  function onResize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  }

  // 应用公众定制版文案（标题 / 日期 / 副标题 / 结尾祝福）；原版无配置则跳过
  function applyCustomTexts() {
    if (!CUSTOM) return;
    const set = (sel, txt) => {
      if (txt == null || txt === "") return;
      const el = document.querySelector(sel);
      if (el) el.textContent = txt;
    };
    set(".intro-title-top", CUSTOM.date);
    set(".intro-title", CUSTOM.title);
    set(".intro-sub", CUSTOM.sub);
    set(".fht-year", CUSTOM.date);
    set(".fht-sub", CUSTOM.memo || CUSTOM.sub);
    if (CUSTOM.wish) {
      const w = document.getElementById("finale-wish");
      if (w) w.innerHTML = String(CUSTOM.wish).replace(/\n/g, "<br/>");
    }
  }

  /* ---------- 场景切换 ---------- */
  function setHint() {
    let text = "";
    if (state === STATE.ALBUM) text = mode === "interactive" ? HINTS.ALBUM_INTERACTIVE : HINTS.ALBUM_AUTO;
    else if (state === STATE.ENDING) text = mode === "interactive" ? HINTS.ENDING_INTERACTIVE : HINTS.ENDING_AUTO;
    else text = HINTS[state] || "";
    dom.hint.textContent = text;
    dom.hint.classList.toggle("hidden", !text);
  }

  // 临时覆盖提示（如照片放大时显示“放回”提示）
  function setHintText(text) {
    dom.hint.textContent = text || "";
    dom.hint.classList.toggle("hidden", !text);
  }

  // 场景切换时清空旧的手势候选与触发缓存
  function resetGestureTrigger() {
    if (tracker && tracker.resetTrigger) tracker.resetTrigger();
  }

  let lastCapIdx = -1;
  function showCaption(index) {
    if (index === lastCapIdx) return;
    lastCapIdx = index;
    const seg = SEGMENTS[Math.min(SEGMENTS.length - 1, Math.floor((index / gallery.count) * SEGMENTS.length))];
    dom.captionLine.innerHTML = seg.map((l) => `<span>${l}</span>`).join("<br/>");
    dom.caption.classList.remove("hidden");
  }

  function enterAlbum() {
    state = STATE.ALBUM;
    lastCapIdx = -1;
    gallery.group.visible = true;
    dom.intro.classList.add("leave");
    envelope.startFade();
    resetGestureTrigger();
    if (mode === "interactive") {
      // Cover Flow 弧形相册：从中间照片开始，手掌连续控制左右滑动
      gallery.setMode("interactive");
      gallery.setCarouselTarget((gallery.count - 1) / 2);
      carouselLocked = true;   // 初始锁定在中间照片
      palmRefX = null;
      lastPalmX = null;
      palmVel = 0;
      stillMs = 0;
      dom.caption.classList.add("hidden");
      cameraTarget.set(0, 0.1, 6.2);
      cameraLook.set(0, 0.1, -0.8);
      setHint();
    } else {
      // 自动观看：单张居中自动播放
      gallery.reset();
      gallery.setMode("auto");
      dom.caption.classList.remove("hidden");
      showCaption(gallery.index);
      cameraTarget.set(0, 0, 5.2);
      cameraLook.set(0, 0, 0);
      setHint();
    }
    if (sfx) sfx.play("whoosh");   // 进入相册的空间穿越音效
  }

  function openEnvelope() {
    state = STATE.OPENING;
    envelope.setOpen(true);
    const center = envelope.group.position.clone();
    center.z += 0.2;
    particles.burst(center);
    transition = 3.2;   // 3–4 秒过渡
    resetGestureTrigger();
    setHint();
    if (sfx) {
      sfx.play("envelope_open");      // 火漆 + 纸张拆封
      setTimeout(() => sfx.play("envelope_paper"), 300);    // 纸张摩擦
      setTimeout(() => sfx.play("envelope_sparkle"), 650);  // 金色星光飞出
    }
  }

  function enterFinale() {
    state = STATE.FINALE;
    transition = 0;   // 清除开信过渡计时
    gallery.mode = "montage";   // 切到蒙太奇布局，让照片消散动画在 stage0 生效
    gallery.disperse();
    heart.hide();
    heart.setFade(1);
    countdown.hide();
    fireworks.stop();
    if (pointer) { pointer.hideTip(); pointer.clearOrb(); }
    fistCharging = false;
    // 清空所有祝福层，按阶段依次浮现
    dom.heartText.classList.add("hidden");
    dom.finaleText.textContent = "";
    dom.finaleYear.classList.add("hidden");
    dom.finaleWish.classList.add("hidden");
    dom.caption.classList.add("hidden");
    dom.finale.classList.remove("hidden");
    finaleTime = 0;
    finaleStage = 0;
    letterIdx = 0;
    letterSub = 0;
    montageWallShown = false;
    curCount = "";
    if (dom.montageBg) { dom.montageBg.classList.remove("show"); dom.montageBg.classList.add("hidden"); }
    cameraTarget.set(0, 0.3, 7.2);
    resetGestureTrigger();
    setHint();
    if (sfx) sfx.play("starlight_disperse");   // 照片消散星光散落
  }

  // 最终定格：握拳触发额外烟花惊喜（一次性，5 秒后自动恢复定格）
  function enterFirework() {
    state = STATE.FIREWORK;
    fireworkTime = 0;
    particles.burst(new THREE.Vector3(0, 0, 0.5));   // 星光向心汇聚
    fireworks.start(5);                               // 约 5 秒盛大烟花
    if (heart.breatheBoost) heart.breatheBoost();     // 爱心呼吸放大一次
    resetGestureTrigger();
    setHint();
    if (sfx) { sfx.play("firework_energy"); sfx.duckMusic(true); }   // 星光能量汇聚声 + 音乐 duck
  }

  // 回到最终定格（额外烟花结束后）
  function backToEnding() {
    state = STATE.ENDING;
    fireworkTime = 0;
    if (sfx) sfx.duckMusic(false);   // 背景音乐恢复
    resetGestureTrigger();
    setHint();
  }

  // 重新体验：唯一返回首页入口（仅右上角按钮触发，手势不允许返回）
  function restart() {
    state = STATE.INTRO;
    transition = 0;
    gallery.reset();
    gallery.group.visible = false;
    if (pointer) { pointer.hideTip(); pointer.clearOrb(); }
    fistCharging = false;
    montageWallShown = false;
    if (dom.montageBg) { dom.montageBg.classList.remove("show"); dom.montageBg.classList.add("hidden"); }
    gallery.cards.forEach((c) => {
      const u = c.userData;
      u.targetOpacity = 0;
      if (u.mats) u.mats.forEach((m) => { if ("opacity" in m) m.opacity = 0; });
    });
    heart.hide();
    heart.setFade(1);
    countdown.hide();
    fireworks.stop();
    envelope.setOpen(false);
    envelope.visibleFade = 1;
    envelope._fading = false;
    envelope.group.visible = true;
    dom.finale.classList.add("hidden");
    dom.caption.classList.add("hidden");
    dom.heartText.classList.add("hidden");
    dom.finaleYear.classList.add("hidden");
    dom.finaleWish.classList.add("hidden");
    dom.finaleText.textContent = "";
    dom.intro.classList.remove("leave");
    cameraTarget.set(0, 0.2, 4.6);
    resetGestureTrigger();
    setHint();
  }

  /* ---------- 手势回调（一次性触发 + 持续追踪分离，按场景/模式分发） ---------- */
  function onGesture(gesture) {
    let acted = false;
    if (gesture === "open") {
      if (state === STATE.INTRO) {
        openEnvelope(); acted = true;
      } else if (mode === "interactive" && state === STATE.ALBUM && gallery.focused) {
        // 张开手掌：抓取的照片平滑回到原位
        gallery.unfocus(); onUnfocusPhoto(); acted = true;
      }
    } else if (gesture === "pinch") {
      // 拇指食指捏合：直接抓取当前屏幕中央照片（无需精准瞄准），只触发一次
      if (mode === "interactive" && state === STATE.ALBUM && !gallery.focused) {
        const idx = gallery.grab();
        if (idx >= 0) { onFocusPhoto(idx); acted = true; }
      }
    } else if (gesture === "peace") {
      if (mode === "interactive" && state === STATE.ALBUM && !gallery.focused) {
        enterFinale(); acted = true;
      }
    }
    if (acted) particles.burst(new THREE.Vector3(0, 0, 0.5));
  }

  // 持续交互回调：食指指尖 / 掌心实时位置、捏合 / 握拳持续状态
  function onTracking(info) {
    if (mode !== "interactive") return;

    if (state === STATE.ALBUM) {
      _trackAlbum(info);
    } else if (state === STATE.ENDING) {
      _trackEnding(info);
    }
  }

  // 相册场景：Cover Flow 连续手掌位置控制（隔空滑动相册）+ 掌心星光拖尾
  function _trackAlbum(info) {
    const now = performance.now();

    if (!info.hand) {
      // 手离开：保持当前相册位置，重建参考点；已抓取照片保持展示
      pinchApproach = 0;
      gallery.setPinchApproach(0);
      if (!noHandSince) noHandSince = now;
      if (now - noHandSince > 150) {
        if (!gallery.focused) {
          palmRefX = null;
          lastPalmX = null;
          palmVel = 0;
          stillMs = 0;
          carouselLocked = true;
          pointer.hidePalm();
        }
        pointer.hideTip();
      }
      return;
    }
    noHandSince = 0;

    if (info.palm) {
      lastPalmNdc.x = info.palm.x * 2 - 1;
      lastPalmNdc.y = -(info.palm.y * 2 - 1);
    }

    // 已抓取照片：自然放下手持续展示（张开手掌返回由 onGesture 处理）
    if (gallery.focused) {
      pointer.hideTip();
      pointer.hidePalm();
      pinchApproach = 0;
      gallery.setPinchApproach(0);
      return;
    }

    const palmX = info.palm ? info.palm.x : 0.5;
    const palmY = info.palm ? info.palm.y : 0.5;

    // 视觉反馈：掌心金色星光拖尾（移动时自动撒星光）
    pointer.setPalm(palmX, palmY);

    // 捏合接近：连续视觉反馈 + 冻结相册滑动 + 锁定当前中央照片
    const approach = info.pinchApproach || 0;
    if (approach > 0.02) {
      if (pinchApproach <= 0.02) {
        // 刚开始接近：吸附锁定当前中央照片，重置参考点避免松手后跳变
        gallery.setCarouselTarget(Math.round(gallery.carouselTarget));
        palmRefX = null;
        lastPalmX = null;
        palmVel = 0;
        stillMs = 0;
        carouselLocked = true;
      }
      pinchApproach = approach;
      gallery.setPinchApproach(approach);
      // 金色星光粒子：中央照片周围少量散发（节流）
      if (now - lastPinchSparkleT > 90) {
        lastPinchSparkleT = now;
        const cidx = Math.round(gallery.carousel);
        const pos = gallery.getCardPos(cidx);
        if (pos) {
          pointer.palmTrail.emit(
            pos.x + (Math.random() - 0.5) * 1.2,
            pos.y + 0.1 + (Math.random() - 0.5) * 2.0,
            pos.z + 0.3
          );
        }
      }
      return;   // 接近过程中跳过手掌滑动控制
    }
    pinchApproach = 0;
    gallery.setPinchApproach(0);

    // 手掌进入识别区：记录初始参考点
    if (palmRefX === null) {
      palmRefX = palmX;
      palmRefCarousel = gallery.carouselTarget;
      lastPalmX = palmX;
      lastPalmT = now;
      return;
    }

    // 速度估计（EMA 平滑，单位：每秒屏幕宽比例）
    const dtms = lastPalmT ? Math.max(1, now - lastPalmT) : 16;
    const vel = lastPalmX != null ? (palmX - lastPalmX) / (dtms / 1000) : 0;
    palmVel = palmVel * 0.6 + vel * 0.4;
    lastPalmX = palmX;
    lastPalmT = now;

    // 停止检测：速度低持续一段时间 → 平滑吸附到最近照片并锁定
    if (Math.abs(palmVel) < CAROUSEL_STOP_VEL) {
      stillMs += dtms;
      if (stillMs >= CAROUSEL_STILL_MS && !carouselLocked) {
        carouselLocked = true;
        gallery.setCarouselTarget(Math.round(gallery.carouselTarget));
        if (sfx) sfx.play("crystal_chime", { vol: 0.22, rate: 1.15 });   // 轻微吸附音效
      }
    } else {
      stillMs = 0;
      if (carouselLocked) {
        // 重新开始移动：从当前锁定位置建立新参考点，避免跳变
        carouselLocked = false;
        palmRefX = palmX;
        palmRefCarousel = gallery.carouselTarget;
        return;
      }
      // 连续控制：掌心左移 → 相册左移（carousel 增大），带死区 + 速度限制
      const dx = palmX - palmRefX;
      const dead = CAROUSEL_DEADZONE;
      const e = Math.abs(dx) < dead ? 0 : dx - Math.sign(dx) * dead;
      const target = palmRefCarousel - e * CAROUSEL_SENS;
      // 速度限制：每推理帧最多变化 0.3 张，避免手掌快移导致相册瞬移
      const cur = gallery.carouselTarget;
      const maxStep = 0.3;
      gallery.setCarouselTarget(cur + Math.max(-maxStep, Math.min(maxStep, target - cur)));
    }
  }

  // 最终定格场景：握拳蓄力能量球，张开手掌释放烟花（永不返回首页）
  function _trackEnding(info) {
    const palm = info.palm;
    if (!info.hand) {
      // 手移出摄像头：光球自然消散，不误触发返回，也不释放烟花
      fistCharging = false;
      pointer.clearOrb();
      return;
    }

    if (info.fist) {
      if (!fistCharging) {
        fistCharging = true;
        fistChargeStart = performance.now();
        if (sfx) sfx.play("firework_energy", { rate: 0.85 });   // 能量汇聚音效
      }
      const charge = Math.min(1, (performance.now() - fistChargeStart) / 1500);   // 1.5s 蓄满
      lastPalmNdc.x = palm.x * 2 - 1;
      lastPalmNdc.y = -(palm.y * 2 - 1);
      pointer.setOrb(palm.x, palm.y, charge);
    } else {
      // 握拳结束：释放烟花（手仍在画面内才释放）
      if (fistCharging) {
        const held = (performance.now() - fistChargeStart) / 1500;
        if (held > 0.2) releaseFirework(Math.min(1, held));
        fistCharging = false;
        pointer.clearOrb();
      }
    }
  }

  // 在掌心屏幕位置释放烟花，规模与蓄力时长相关
  function releaseFirework(charge) {
    if (!pointer || !fireworks) return;
    const p = pointer.screenToWorld(lastPalmNdc.x, lastPalmNdc.y, -1.0);
    fireworks.explodeAt(p.x, p.y, charge);
    // 真实烟花音效由 fireworks.onBoom 按位置触发（左右声道映射）
  }

  // 捏合抓取照片：飞向中央放大 + 星光扩散 + 情书文字缓缓出现
  function onFocusPhoto(idx) {
    pinchApproach = 0;
    gallery.setPinchApproach(0);
    setHintText("自然放下手 · 张开手掌放回照片");
    dom.caption.classList.remove("hidden");
    dom.captionLine.innerHTML = `<span>${PHOTO_CAPTIONS[idx] || ""}</span>`;
    if (sfx) {
      sfx.play("crystal_chime", { vol: 0.5, rate: 0.95 });       // 清脆温柔
      sfx.play("envelope_sparkle", { vol: 0.2 });                 // 星光扩散
      sfx.play("shutter", { vol: 0.7 });                          // 快门抓取
    }
    if (particles) particles.burst(new THREE.Vector3(0, 0, 0.6));
  }

  // 张开手掌放回照片（回到 Cover Flow 相册）
  function onUnfocusPhoto() {
    dom.caption.classList.add("hidden");
    setHint();
    if (sfx) sfx.play("whoosh", { vol: 0.35 });
  }

  function onStatus(info) {
    if (info.handCount === 0) { dom.camStatus.textContent = "未检测到手"; return; }
    const map = { open: "手掌张开", fist: "握拳", peace: "比耶", pinch: "捏合", point: "食指", other: "其他手势" };
    let txt = map[info.candidate] || "识别到手";
    // 附上捏合诊断：当前两指归一化距离，让用户能直接看到捏合是否接近触发阈值
    if (info.thumbIdxDist != null) {
      txt += " · 两指 " + Math.round(info.thumbIdxDist * 100) + "%";
    }
    dom.camStatus.textContent = txt;
  }

  function onError(msg) {
    // 摄像头失败：自动进入“直接观看”模式，不影响完整体验
    dom.errorBox.classList.remove("hidden");
    dom.errorBox.innerHTML = "⚠ 手势识别未能启用：" + msg + "<br/>已自动进入回忆观看模式，音乐照常播放。";
    dom.camWrap.classList.add("hidden");
    watch(true);
  }

  /* ---------- 工具栏 / 快捷键 ---------- */
  function initToolbar() {
    dom.musicBtn.addEventListener("click", async () => {
      const on = await global.GreetingAudio.toggle();
      dom.musicBtn.classList.toggle("off", !on);
    });
    dom.volSlider.addEventListener("input", () => {
      global.GreetingAudio.setVolume(parseFloat(dom.volSlider.value));
    });
    // 环境音效独立开关
    if (dom.sfxBtn) {
      dom.sfxBtn.addEventListener("click", () => {
        const on = sfx ? sfx.toggle() : false;
        dom.sfxBtn.classList.toggle("off", !on);
      });
    }
    // 本地音乐选择：直接选电脑上的 MP3 播放，不上传、不改项目路径
    if (dom.pickMusicBtn && dom.fileMusic) {
      dom.pickMusicBtn.addEventListener("click", () => dom.fileMusic.click());
      dom.fileMusic.addEventListener("change", async () => {
        const f = dom.fileMusic.files && dom.fileMusic.files[0];
        if (!f) return;
        const ok = global.GreetingAudio.setLocalFile(f);
        if (ok) {
          dom.musicBtn.classList.remove("off");
          dom.musicBtn.title = "正在播放：" + f.name;
        } else {
          dom.musicBtn.title = "仅支持 MP3 / WAV / OGG / M4A 音频";
        }
        dom.fileMusic.value = "";   // 允许重复选择同一文件
      });
    }
    dom.fullBtn.addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    });
    dom.camBtn.addEventListener("click", () => dom.camWrap.classList.toggle("hidden"));
    // 重新体验（唯一返回首页入口）
    if (dom.restartBtn) dom.restartBtn.addEventListener("click", () => restart());

    // 画质三档按钮
    if (dom.qualityRow) {
      Object.keys(QUALITY).forEach((k) => {
        const b = document.createElement("button");
        b.textContent = QUALITY[k].label;
        b.dataset.q = k;
        b.title = "画质：" + QUALITY[k].label;
        b.addEventListener("click", () => setQuality(k));
        dom.qualityRow.appendChild(b);
      });
    }

    addEventListener("keydown", (e) => {
      if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
      } else if (e.key === "h" || e.key === "H") {
        pureMode = !pureMode;
        document.body.classList.toggle("pure", pureMode);
        if (tracker) tracker.setShooting(pureMode);
      } else if (e.key === "m" || e.key === "M") {
        // 鼠标模拟食指追踪测试模式（无摄像头时检查指尖跟随/吸附）
        mouseSim = !mouseSim;
        document.body.classList.toggle("mouse-sim", mouseSim);
        setHintText(mouseSim ? "鼠标模拟中 · 移动手掌滑动相册，点击抓取/放回" : "");
        if (!mouseSim) setHint();
      } else if (e.code === "Space") {
        e.preventDefault();
        if (state === STATE.ALBUM) {
          gallery.playing = !gallery.playing;
        }
      }
    });
  }

  /* ---------- 触摸备用（保留滑动翻页 / 轻点解锁） ---------- */
  function initTouch() {
    let sx = 0, sy = 0, st = 0, dragging = false;
    const el = renderer.domElement;
    el.addEventListener("pointerdown", (e) => {
      dragging = true; sx = e.clientX; sy = e.clientY; st = performance.now();
    });
    addEventListener("pointerup", (e) => {
      if (!dragging) return;
      dragging = false;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      const dt = performance.now() - st;
      if (state === STATE.ALBUM) {
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
          if (dx < 0) gallery.next(); else gallery.prev();
        } else if (dt < 250) {
          enterFinale(); // 轻点解锁惊喜
        }
      } else if (state === STATE.INTRO && dt < 250) {
        openEnvelope();
      }
    });
  }

  /* ---------- 鼠标模拟手掌控制测试模式（M 键切换，无摄像头环境检查滑动/抓取） ---------- */
  function initMouseSim() {
    const el = renderer.domElement;
    el.addEventListener("pointermove", (e) => {
      if (!mouseSim || state !== STATE.ALBUM || gallery.focused) return;
      const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
      _trackAlbum({
        hand: true, gesture: "open",
        finger: { x: x, y: y },
        palm: { x: x, y: y },
        pinch: false, fist: false,
      });
    });
    el.addEventListener("pointerdown", (e) => {
      if (!mouseSim || state !== STATE.ALBUM) return;
      e.preventDefault();
      if (gallery.focused) {
        // 已抓取：点击放回（模拟张开手掌）
        gallery.unfocus(); onUnfocusPhoto();
      } else {
        // 未抓取：点击抓取屏幕中央照片（模拟捏合）
        const idx = gallery.grab();
        if (idx >= 0) onFocusPhoto(idx);
      }
    });
  }

  /* ---------- 启动（两个入口） ---------- */
  // 入口一：开启手势互动（请求摄像头 + 启动音乐，沉浸式实时互动模式）
  async function start() {
    dom.startBtn.disabled = true;
    if (dom.watchBtn) dom.watchBtn.disabled = true;
    dom.startBtn.textContent = "正在开启…";
    mode = "interactive";

    const musicOn = await global.GreetingAudio.start();
    dom.musicBtn.classList.toggle("off", !musicOn);
    if (!global.GreetingAudio.available) dom.musicBtn.title = "背景音乐待接入（assets/music/special-person.m4a）";

    tracker = new HandTracker();
    tracker.start(dom.camVideo, {
      onGesture, onTracking, onStatus, onError,
      onPerf: (p) => {
        perf.inferFps = p.inferFps; perf.camFps = p.camFps; perf.inferMs = p.inferMs;
        updatePerfPanel();
      },
    });

    dom.intro.classList.add("leave");
    dom.toolbar.classList.remove("hidden");
  }

  // 入口二：直接观看回忆（不请求摄像头，自动播放模式）
  async function watch(fromError) {
    if (!fromError) {
      dom.watchBtn.disabled = true;
      dom.startBtn.disabled = true;
    }
    mode = "auto";
    const musicOn = await global.GreetingAudio.start();
    dom.musicBtn.classList.toggle("off", !musicOn);
    if (!global.GreetingAudio.available) dom.musicBtn.title = "背景音乐待接入（assets/music/special-person.m4a）";

    dom.intro.classList.add("leave");
    dom.toolbar.classList.remove("hidden");
    // 不请求摄像头，直接打开信封进入自动播放
    openEnvelope();
  }

  /* ---------- 高潮六阶段状态机（彩蛋动画由时间轴独立推进，不依赖手势） ---------- */
  function _showLetter(i) {
    const seg = LETTER[i];
    dom.finaleText.innerHTML = seg.lines.map((l) => `<span>${l}</span>`).join("<br/>");
  }

  // 第四幕：主照片放大模糊背景 + 深色渐变（CSS 层，其余幕隐藏）
  function _setMontageBg(idx) {
    if (!dom.montageBg) return;
    if (idx === 3) {
      dom.montageBg.classList.remove("hidden");
      const scenes = montageScenes();
      const bgIdx = scenes[3] && scenes[3][0] ? scenes[3][0].idx : 0;
      const bgUrl = (gallery && gallery.photos && gallery.photos[bgIdx]) ? gallery.photos[bgIdx] : "assets/photos/photo-07.jpg";
      dom.montageBg.style.backgroundImage = `url(${bgUrl})`;
      requestAnimationFrame(() => dom.montageBg.classList.add("show"));
    } else {
      dom.montageBg.classList.remove("show");
    }
  }

  function updateFinaleScript(dt) {
    finaleTime += dt;
    const t = finaleTime;
    document.body.dataset.fstage = finaleStage;
    document.body.dataset.ftime = t.toFixed(2);
    document.body.dataset.letter = letterIdx;

    // 阶段 0 · 回忆汇聚：照片飞向空中并分解为粒子（约 3s）
    if (finaleStage === 0) {
      if (t >= 3) {
        finaleStage = 1; finaleTime = 0;
        gallery.group.visible = false;   // 照片消散后彻底隐藏，不再出现半透明照片
        heart.show();
        dom.heartText.classList.remove("hidden");
        if (sfx) {
          sfx.play("starlight_rise");     // 粒子汇聚梦幻上升
          sfx.play("crystal_chime", { delay: 0.4 });   // 爱心形成水晶闪烁
          sfx.play("heartbeat", { delay: 1.2 });       // 心跳
        }
      }
      return;
    }

    // 阶段 1 · 粒子爱心：汇聚成发光爱心，浮现 2021—2026 / 五年了（约 4s）
    if (finaleStage === 1) {
      if (t >= 4) {
        finaleStage = 2; finaleTime = 0; letterIdx = 0; letterSub = 0;
        dom.heartText.classList.add("hidden");
        heart.setFade(0.6);   // 爱心转柔和，衬托情书
        _showLetter(0);
        if (sfx) sfx.play("letter_sparkle");   // 情书轻微星光
      }
      return;
    }

    // 阶段 2 · 电影感照片回忆蒙太奇：五幕（文字 + 照片同步，情绪递进）
    if (finaleStage === 2) {
      // 第一幕起始：立即展示第一张照片
      if (letterIdx === 0 && letterSub < 0.05) {
        gallery.montageSet(montageScenes()[0]);
      }
      // 第五幕中段：剩余照片散落浮现后转为完整回忆照片墙
      if (letterIdx === 4 && letterSub > 2.2 && !montageWallShown) {
        montageWallShown = true;
        gallery.montageWall();
        if (sfx) sfx.play("whoosh", { vol: 0.3 });
      }

      letterSub += dt;
      if (letterSub >= LETTER[letterIdx].dur) {
        letterIdx++; letterSub = 0; montageWallShown = false;
        if (letterIdx < LETTER.length) {
          _showLetter(letterIdx);
          if (letterIdx === 4) {
            gallery.montageSet(montageScenes()[4]);   // 第五幕先散落浮现
          } else {
            gallery.montageSet(montageScenes()[letterIdx]);
          }
          _setMontageBg(letterIdx);
          if (sfx) sfx.play("letter_sparkle", { vol: 0.7 });
        } else {
          // 五幕结束：照片墙分解成漫天星尘，爱心重新亮起（星尘汇聚成爱心）
          finaleStage = 3; finaleTime = 0; curCount = "";
          dom.finaleText.textContent = "";
          gallery.disperse();
          heart.show();
          heart.setFade(1);
          if (sfx) { sfx.play("starlight_disperse"); sfx.play("heartbeat", { delay: 0.5 }); }
        }
      }
      return;
    }

    // 阶段 3 · 跨年倒计时：粒子点云 3 → 2 → 1，每个 1 秒
    if (finaleStage === 3) {
      const num = String(Math.max(1, Math.ceil(3 - t)));
      if (num !== curCount) {
        curCount = num;
        countdown.show(num);
        if (sfx) sfx.play("countdown_chime", { variant: num });   // 钟声与数字精确同步
      }
      if (t >= 3) {
        finaleStage = 4; finaleTime = 0;
        countdown.hide();
        fireworks.start(12);
        dom.finaleYear.classList.remove("hidden");
        dom.finaleWish.classList.remove("hidden");
        if (sfx) { sfx.play("firework_finale"); sfx.duckMusic(true); }   // 2027 出现时最盛大绽放 + 音乐 duck
      }
      return;
    }

    // 阶段 4 · 2027 烟花盛宴（约 12s），结束后进入最终定格
    if (finaleStage === 4) {
      if (t >= 12) {
        finaleStage = 5;
        fireworks.stop();
        state = STATE.ENDING;   // 最终定格：删除半透明照片，只留爱心 / 文字 / 远处烟花
        if (sfx) sfx.duckMusic(false);   // 烟花结束，背景音乐恢复
        resetGestureTrigger();
        setHint();
      }
      return;
    }

    // 阶段 5 · 最终定格：不做额外处理（远处烟花由 animate 低频补充）
  }

  /* ---------- 渲染循环 ---------- */
  let ambientTimer = 0;
  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const elapsed = clock.elapsedTime;

    // 开信过渡推进
    if (transition > 0) {
      transition -= dt;
      if (transition <= 0 && state === STATE.OPENING) enterAlbum();
    }

    // 握拳额外烟花计时：约 5 秒后恢复最终定格
    if (state === STATE.FIREWORK) {
      fireworkTime += dt;
      if (fireworkTime >= 5) {
        fireworks.stop();
        backToEnding();
      }
    }

    // 背景氛围常显（粒子量随画质档位）
    particles.update(dt, elapsed);

    // 手势光点 / 能量球实时视觉反馈（交互模式）
    if (pointer) pointer.update(dt, elapsed);

    // 分场景停更：无关模块不参与本帧计算
    if (state === STATE.INTRO) {
      envelope.update(dt, elapsed);
    } else if (state === STATE.OPENING) {
      envelope.update(dt, elapsed);
    } else if (state === STATE.ALBUM) {
      envelope.update(dt, elapsed);   // 内部淡出收尾后自停
      gallery.update(dt, elapsed);
    } else if (state === STATE.FINALE) {
      gallery.update(dt, elapsed);     // stage0 照片消散 / stage2 蒙太奇
      if (finaleStage === 1 || finaleStage === 2 || finaleStage === 3) heart.update(dt, elapsed);
      if (finaleStage === 3) countdown.update(dt, elapsed);
      else if (finaleStage === 4) fireworks.update(dt);
    } else if (state === STATE.ENDING) {
      heart.update(dt, elapsed);       // 爱心心跳
      // 远处少量低频烟花（最终定格背景氛围）
      ambientTimer -= dt;
      if (ambientTimer <= 0) {
        ambientTimer = 1.8 + Math.random() * 1.6;
        fireworks.burstOnce();
      }
      fireworks.update(dt);
    } else if (state === STATE.FIREWORK) {
      heart.update(dt, elapsed);
      fireworks.update(dt);
    }

    if (state === STATE.ALBUM) showCaption(gallery.index);
    if (state === STATE.FINALE) updateFinaleScript(dt);

    // 相机平滑移动（相册阶段带轻微镜头呼吸）
    const breathZ = state === STATE.ALBUM ? Math.sin(elapsed * 0.5) * 0.08 : 0;
    const breathY = state === STATE.ALBUM ? Math.sin(elapsed * 0.35) * 0.04 : 0;
    camTargetTmp.set(cameraTarget.x, cameraTarget.y + breathY, cameraTarget.z + breathZ);
    camera.position.lerp(camTargetTmp, Math.min(1, dt * 2.5));
    camera.lookAt(cameraLook);

    renderer.render(scene, camera);

    // ---- 渲染帧率与 GPU 负担采集（与推理帧率分开统计） ----
    perf._rFrames++;
    if (!perf._rStart) perf._rStart = Date.now();
    if (Date.now() - perf._rStart >= 1000) {
      perf.renderFps = Math.round((perf._rFrames * 1000) / (Date.now() - perf._rStart));
      perf._rFrames = 0; perf._rStart = Date.now();
      autoAdjust();
    }
    perf.calls = renderer.info.render.calls;
    perf.triangles = renderer.info.render.triangles;
    perf.points = renderer.info.render.points;
    updatePerfPanel();
  }

  /* ---------- 画质档位与自动调节 ---------- */
  function setQuality(key) {
    if (!QUALITY[key]) return;
    qualityKey = key;
    perf.auto = false;
    const q = quality();
    if (renderer) {
      renderer.setPixelRatio(q.pixelRatio);
      renderer.setSize(innerWidth, innerHeight);
    }
    if (gallery) gallery.applyQuality(q);
    if (particles) particles.applyQuality(q);
    if (heart && heart.applyQuality) heart.applyQuality(q);
    if (countdown && countdown.applyQuality) countdown.applyQuality(q);
    if (fireworks && fireworks.applyQuality) fireworks.applyQuality(q);
    updatePerfPanel();
  }

  function autoAdjust() {
    if (!perf.renderFps) { perf._lowStreak = 0; return; }
    if (perf.renderFps < 45) perf._lowStreak++; else perf._lowStreak = 0;
    if (perf._lowStreak >= 3 && qualityKey !== "low") {
      perf.auto = true;
      const order = ["high", "balanced", "low"];
      const idx = order.indexOf(qualityKey);
      setQuality(order[Math.min(order.length - 1, idx + 1)]);
      perf._lowStreak = 0;
    }
  }

  function updatePerfPanel() {
    const panel = document.getElementById("perf-panel");
    if (!panel) return;
    const q = quality();
    panel.innerHTML =
      "<div>渲染 <b style='color:#e8d3a3'>" + perf.renderFps + " FPS</b>　推理 <b style='color:#e8d3a3'>" + perf.inferFps + " FPS</b>　摄像头 <b style='color:#e8d3a3'>" + perf.camFps + " FPS</b></div>" +
      "<div>绘制 <b style='color:#e8d3a3'>" + perf.calls + "</b> 次　三角形 <b style='color:#e8d3a3'>" + perf.triangles + "</b>　点粒子 <b style='color:#e8d3a3'>" + perf.points + "</b></div>" +
      "<div>画质：<b style='color:#9fe0b0'>" + q.label + "</b>" + (perf.auto ? "（自动降级）" : "") + "　推理 " + perf.inferMs + "ms　场景 " + state + "</div>";
  }

  try {
    applyCustomTexts();
    initThree();
    initToolbar();
    initTouch();
    initMouseSim();
    setHint();
    animate();
  } catch (e) {
    onError("WebGL 初始化失败：" + (e && e.message ? e.message : String(e)));
  }

  // 自检 / 调试出口
  global.PERF = { quality, QUALITY };
  global.__app = {
    get state() { return state; },
    get mode() { return mode; },
    get finaleStage() { return finaleStage; },
    get focused() { return gallery ? gallery.focused : false; },
    get focusIdx() { return gallery ? gallery.focusIdx : -1; },
    get hoverIdx() { return gallery ? gallery.hoverIdx : -1; },
    enterAlbum, enterFinale, restart, openEnvelope, enterFirework,
    simulateGesture: onGesture,         // 供无摄像头环境模拟一次性手势事件
    simulateTracking: onTracking,       // 供无摄像头环境模拟持续追踪（手指/捏合/握拳）
    debugMode: (m) => { mode = m; },    // 供无摄像头环境切换交互模式，验证 interactive 逻辑
    releaseFirework,
    gallery, heart, envelope, particles, countdown, fireworks, pointer, perf,
  };

  dom.startBtn.addEventListener("click", start);
  if (dom.watchBtn) dom.watchBtn.addEventListener("click", () => watch(false));
})(window);
