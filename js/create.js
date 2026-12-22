/* ============ 公众定制版入口：上传照片 / 填文案 / 本地生成专属相册 ============
   所有照片仅用 URL.createObjectURL 在本地浏览器内存处理，
   不上传服务器、不写入公共仓库、不持久化。 */
(function () {
  "use strict";

  // 公开演示素材（用户未上传照片时用于预览，与私人合照完全分开）
  const DEMO_PHOTOS = [
    "assets/demo/demo-01.jpg",
    "assets/demo/demo-02.jpg",
    "assets/demo/demo-03.jpg",
    "assets/demo/demo-04.jpg",
    "assets/demo/demo-05.jpg",
    "assets/demo/demo-06.jpg",
  ];

  // 通用文案（不特指任何一对，公众版默认使用）
  const DEFAULT_SEGMENTS = [
    ["有些瞬间，", "值得被好好珍藏。"],
    ["不知不觉，", "相册里多了好多珍贵的照片。"],
    ["好像也没做什么特别的事，", "只是一起走过了很多日子。"],
    ["有些画面，", "拍下来的时候并没有觉得特别。"],
    ["直到今天重新翻开，", "才发现那些普通的日子，", "已经闪闪发光。"],
    ["一不小心，", "我们就一起走了这么远。"],
    ["很庆幸，", "这些回忆里一直都有你。"],
  ];

  const DEFAULT_CAPTIONS = [
    "这是我们的第一张合照。",
    "你笑起来的样子，最好看。",
    "那天天气很好，心情也是。",
    "一起吃过的饭，都值得纪念。",
    "普通的日子，因为你在才珍贵。",
    "路很远，但一起走就不累。",
    "拍下这张的时候，没想过会保存这么久。",
    "后来相册里，到处都是你的身影。",
    "原来不知不觉，已经一起走了这么远。",
    "谢谢你，一直在我身边。",
    "以后也要这样，一直一直在一起。",
    "最好的时光，是和你一起。",
  ];

  let uploadedUrls = [];   // ObjectURL 列表（本地内存）

  const el = (id) => document.getElementById(id);
  const setup = el("setup");
  const intro = el("intro");
  const uploadZone = el("upload-zone");
  const fileInput = el("file-photos");
  const photoGrid = el("photo-grid");
  const photoCount = el("photo-count");
  const inTitle = el("in-title");
  const inDate = el("in-date");
  const inWish = el("in-wish");
  const btnGo = el("btn-go");
  const btnClear = el("btn-clear");
  const btnReset = el("btn-reset");
  const btnBack = el("btn-back");

  // 释放全部 ObjectURL
  function revokeAll() {
    uploadedUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) {} });
    uploadedUrls = [];
  }

  // 当前用于预览 / 体验的照片（优先用户上传，否则演示素材）
  function currentPhotos() {
    return uploadedUrls.length ? uploadedUrls : DEMO_PHOTOS.slice();
  }

  function renderGrid() {
    const photos = currentPhotos();
    const usingDemo = uploadedUrls.length === 0;
    photoGrid.innerHTML = "";
    photos.forEach((url, i) => {
      const item = document.createElement("div");
      item.className = "pg-item" + (usingDemo ? " pg-demo" : "");
      const img = document.createElement("img");
      img.src = url;
      img.alt = "照片 " + (i + 1);
      item.appendChild(img);
      if (!usingDemo) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "pg-del";
        del.textContent = "×";
        del.title = "移除这张照片";
        del.addEventListener("click", () => {
          const u = uploadedUrls.splice(i, 1)[0];
          if (u) { try { URL.revokeObjectURL(u); } catch (e) {} }
          renderGrid();
          updateCount();
        });
        item.appendChild(del);
      }
      photoGrid.appendChild(item);
    });
    updateCount();
  }

  function updateCount() {
    const n = uploadedUrls.length;
    photoCount.textContent = n
      ? "已选择 " + n + " 张照片"
      : "尚未上传照片，将使用公开演示素材";
    btnGo.disabled = false; // 允许用演示素材体验
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f.type.indexOf("image/") === 0);
    if (!files.length) return;
    files.forEach((f) => uploadedUrls.push(URL.createObjectURL(f)));
    renderGrid();
    fileInput.value = "";
  }

  function clearPhotos() {
    revokeAll();
    renderGrid();
  }

  function resetAll() {
    revokeAll();
    inTitle.value = "";
    inDate.value = "";
    inWish.value = "";
    renderGrid();
  }

  // 由用户输入生成专属文案
  function buildConfig() {
    const title = inTitle.value.trim() || "我们的专属回忆";
    const date = inDate.value.trim() || "";
    const wish = inWish.value.trim();
    const photos = currentPhotos();

    const caps = photos.map((_, i) => DEFAULT_CAPTIONS[i % DEFAULT_CAPTIONS.length]);

    const d = date || "那天";
    const wishLines = wish ? wish.split(/\n+/).filter(Boolean).slice(0, 3) : ["谢谢你，陪我走过这些日子。"];
    const letter = [
      { lines: [d + "，遇见你的时候。"], dur: 3 },
      { lines: ["我也没想到，", "往后的日子里，", "相册里一直都有你。"], dur: 4 },
      { lines: wishLines, dur: 4.5 },
      { lines: ["很庆幸，", "这些回忆里一直都有你。"], dur: 4 },
      { lines: ["如果时间可以重来，", "我还是会选择遇见你。"], dur: 5 },
    ];

    return {
      photos,
      title,
      date: date || "我们的回忆",
      sub: "Our Story · 专属回忆",
      memo: date ? "我们的故事。" : "一起走过的日子。",
      wish: wish || "往后的日子，也要一起拍好多好多照片。",
      segments: DEFAULT_SEGMENTS,
      captions: caps,
      letter,
    };
  }

  // 进入相册体验
  async function startExperience() {
    window.__CUSTOM_CONFIG__ = buildConfig();
    setup.classList.add("hidden");
    intro.classList.remove("hidden");
    // 配置就绪后再加载主控（main.js 会读取 window.__CUSTOM_CONFIG__）
    try {
      await import("./main.js");
    } catch (e) {
      console.error("相册启动失败：", e);
      setup.classList.remove("hidden");
      intro.classList.add("hidden");
      el("error-box").textContent = "相册启动失败，请重试。";
      el("error-box").classList.remove("hidden");
    }
  }

  // 事件绑定
  uploadZone.addEventListener("click", () => fileInput.click());
  uploadZone.addEventListener("dragover", (e) => { e.preventDefault(); uploadZone.classList.add("drag"); });
  uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("drag"));
  uploadZone.addEventListener("drop", (e) => {
    e.preventDefault();
    uploadZone.classList.remove("drag");
    addFiles(e.dataTransfer.files);
  });
  fileInput.addEventListener("change", () => addFiles(fileInput.files));

  btnGo.addEventListener("click", startExperience);
  btnClear.addEventListener("click", clearPhotos);
  btnReset.addEventListener("click", resetAll);
  if (btnBack) btnBack.addEventListener("click", () => { location.href = "index.html"; });

  renderGrid();
})();
