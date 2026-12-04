
// ==========================================
// SMART GIF STUDIO
// Local FFmpeg + Smart AI
// Lowest Resolution + Gradual Color Reduction
// ==========================================

const $ = (id) => document.getElementById(id);

let ffmpeg = null;
let selectedFile = null;
let inputUrl = null;
let outputUrl = null;
let ffmpegLoaded = false;
let busy = false;

let progressBase = 0;
let progressSpan = 100;

// ==========================================
// LOG
// ==========================================

const log = (message, type = "info") => {
  const panel = $("activityPanel");
  panel.classList.remove("hidden");

  const row = document.createElement("div");
  row.className = `log-entry ${type}`;

  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString("th-TH", {
    hour12: false
  });

  const text = document.createElement("span");
  text.textContent = message;

  row.append(time, text);
  $("logList").append(row);

  while ($("logList").children.length > 120) {
    $("logList").firstElementChild.remove();
  }

  $("logWindow").scrollTop = $("logWindow").scrollHeight;
};

$("clearLog").addEventListener("click", () => {
  $("logList").replaceChildren();
  log("ล้างประวัติ Log แล้ว");
});

// ==========================================
// TOAST
// ==========================================

const toast = (message) => {
  $("toast").textContent = message;
  $("toast").classList.add("show");

  clearTimeout(toast.timer);

  toast.timer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 3200);
};

// ==========================================
// PROGRESS
// ==========================================

const setProgress = (value, title, detail) => {
  $("progressPanel").classList.remove("hidden");

  $("progressBar").style.width =
    `${Math.max(0, Math.min(100, value))}%`;

  $("progressPercent").textContent =
    `${Math.round(value)}%`;

  if (title) {
    $("progressTitle").textContent = title;
  }

  if (detail !== undefined) {
    $("progressText").textContent = detail;
  }
};

// ==========================================
// UTILITIES
// ==========================================

const prettySize = (bytes) => {
  return bytes >= 1048576
    ? `${(bytes / 1048576).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(0)} KB`;
};

const safeName = (name) => {
  return name.replace(/[^\w.-]+/g, "_")
    .replace(/\.[^.]+$/, "") || "video";
};

// ==========================================
// FILE SELECTION
// ==========================================

function chooseFile(file) {
  if (!file) return;

  if (
    file.type &&
    !file.type.startsWith("video/") &&
    !/\.(mp4|mov|mkv|avi|webm|m4v|mpeg|mpg|3gp|wmv|flv)$/i.test(file.name)
  ) {
    toast("ไฟล์นี้อาจไม่ใช่วิดีโอ กรุณาเลือกไฟล์วิดีโอ");
    return;
  }

  selectedFile = file;

  log(
    `เลือกไฟล์: ${file.name} (${prettySize(file.size)})`,
    "success"
  );

  if (inputUrl) {
    URL.revokeObjectURL(inputUrl);
  }

  inputUrl = URL.createObjectURL(file);

  $("fileName").textContent = file.name;

  $("fileMeta").textContent =
    `${prettySize(file.size)} · ${file.type || "video file"}`;

  $("fileInfo").classList.remove("hidden");

  $("videoPreview").src = inputUrl;

  $("videoPreview").onloadedmetadata = () => {
    log(
      `ข้อมูลวิดีโอ: ${$("videoPreview").videoWidth}×${$("videoPreview").videoHeight} px · ${
        Number.isFinite($("videoPreview").duration)
          ? $("videoPreview").duration.toFixed(2) + " วินาที"
          : "ไม่ทราบความยาว"
      }`,
      "info"
    );
  };

  $("videoPreview").classList.remove("hidden");
  $("dropZone").classList.add("hidden");

  $("convertBtn").disabled = false;

  $("resultPanel").classList.add("hidden");
  $("progressPanel").classList.add("hidden");
}

$("fileInput").addEventListener("change", (e) => {
  chooseFile(e.target.files[0]);
});

// ==========================================
// REMOVE FILE
// ==========================================

$("removeFile").addEventListener("click", () => {
  selectedFile = null;

  $("fileInput").value = "";

  $("fileInfo").classList.add("hidden");

  $("videoPreview").classList.add("hidden");
  $("videoPreview").removeAttribute("src");

  $("dropZone").classList.remove("hidden");

  $("convertBtn").disabled = true;

  if (inputUrl) {
    URL.revokeObjectURL(inputUrl);
    inputUrl = null;
  }
});

// ==========================================
// DRAG AND DROP
// ==========================================

["dragenter", "dragover"].forEach((evt) => {
  $("dropZone").addEventListener(evt, (e) => {
    e.preventDefault();
    $("dropZone").classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((evt) => {
  $("dropZone").addEventListener(evt, (e) => {
    e.preventDefault();
    $("dropZone").classList.remove("dragover");
  });
});

$("dropZone").addEventListener("drop", (e) => {
  chooseFile(e.dataTransfer.files[0]);
});

// ==========================================
// SIZE SETTINGS
// ==========================================

document.querySelectorAll(".size-grid button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".size-grid button")
      .forEach((b) => b.classList.remove("active"));

    btn.classList.add("active");

    $("targetSize").value = btn.dataset.size;
  });
});

document.querySelector('[data-size="5"]')
  .classList.add("active");

// ==========================================
// SMART MODE TOGGLE
// ==========================================

$("smartMode").addEventListener("change", () => {
  $("manualSettings").classList.toggle(
    "hidden",
    $("smartMode").checked
  );
});

// ==========================================
// AGAIN BUTTON
// ==========================================

$("againBtn").addEventListener("click", () => {
  $("resultPanel").classList.add("hidden");
  $("progressPanel").classList.add("hidden");

  window.scrollTo({
    top: document.querySelector(".settings-panel")?.offsetTop || 0,
    behavior: "smooth"
  });
});

// ==========================================
// LOAD FFMPEG ASSETS
// ==========================================

async function fetchAssetWithProgress(url, start, end, label) {
  const response = await fetch(url, {
    cache: "force-cache"
  });

  if (!response.ok) {
    throw new Error(`${label}: HTTP ${response.status}`);
  }

  const total =
    Number(response.headers.get("content-length")) || 0;

  let received = 0;

  if (response.body && response.body.getReader) {
    const reader = response.body.getReader();

    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      received += value.byteLength;

      if (total > 0) {
        const ratio = Math.min(1, received / total);

        setProgress(
          start + (end - start) * ratio,
          label,
          `${prettySize(received)} / ${prettySize(total)}`
        );
      } else {
        setProgress(
          start,
          label,
          `ดาวน์โหลดแล้ว ${prettySize(received)}`
        );
      }
    }
  } else {
    const blob = await response.blob();

    received = blob.size;

    setProgress(
      end,
      label,
      `ดาวน์โหลดแล้ว ${prettySize(received)}`
    );
  }

  setProgress(
    end,
    label,
    `ดาวน์โหลดครบ ${prettySize(received)}`
  );

  return url;
}

// ==========================================
// INITIALIZE FFMPEG
// ==========================================

async function loadFFmpeg() {
  if (ffmpegLoaded) return;

  setProgress(
    1,
    "กำลังเตรียม FFmpeg",
    "กำลังโหลดตัวแปลงจากไฟล์ในเว็บไซต์"
  );

  $("engineStatus").textContent = "ENGINE INITIALIZING";

  log("เริ่มโหลด FFmpeg จากไฟล์ใน GitHub Pages", "info");

  try {
    const module = await import("./vendor/ffmpeg/esm/index.js");

    const FFmpegClass = module.FFmpeg;

    if (!FFmpegClass) {
      throw new Error("ไม่พบโมดูล FFmpeg ในโฟลเดอร์ vendor");
    }

    ffmpeg = new FFmpegClass();

    ffmpeg.on("progress", ({ progress }) => {
      if (!Number.isFinite(progress)) return;

      setProgress(
        progressBase +
        Math.max(0, Math.min(1, progress)) * progressSpan,
        "กำลังแปลงวิดีโอ",
        "ความคืบหน้าการประมวลผล GIF"
      );
    });

    ffmpeg.on("log", ({ message }) => {
      if (
        message &&
        /error|failed|invalid|deprecated/i.test(message)
      ) {
        log(message.slice(0, 220), "warn");
      }
    });

    const coreURL = new URL(
      "./vendor/core/esm/ffmpeg-core.js",
      import.meta.url
    ).href;

    const wasmURL = new URL(
      "./vendor/core/esm/ffmpeg-core.wasm",
      import.meta.url
    ).href;

    log("กำลังตรวจสอบ FFmpeg Core (JavaScript)", "info");

    await fetchAssetWithProgress(
      coreURL,
      2,
      7,
      "ดาวน์โหลด FFmpeg Core"
    );

    log("กำลังตรวจสอบ WebAssembly (WASM)", "info");

    await fetchAssetWithProgress(
      wasmURL,
      7,
      92,
      "ดาวน์โหลด FFmpeg WASM"
    );

    setProgress(
      95,
      "กำลังเริ่มต้น FFmpeg",
      "ดาวน์โหลดครบแล้ว · กำลังเริ่ม WebAssembly"
    );

    log("กำลังเริ่มต้น FFmpeg Worker", "info");

    await ffmpeg.load({
      coreURL,
      wasmURL
    });

    setProgress(
      100,
      "FFmpeg พร้อมใช้งาน",
      "โหลด Core และ WASM สำเร็จแล้ว"
    );

    ffmpegLoaded = true;

    $("engineStatus").textContent = "ENGINE ONLINE";

    log("FFmpeg พร้อมใช้งานแล้ว", "success");

  } catch (error) {
    $("engineStatus").textContent = "ENGINE ERROR";

    log(
      `โหลด FFmpeg ไม่สำเร็จ: ${error?.message || error}`,
      "error"
    );

    ffmpeg = null;
    ffmpegLoaded = false;

    console.error("FFmpeg load failed:", error);

    throw error;
  }
}

// ==========================================
// GIF GENERATION
// ==========================================

async function makeGif(inputName, options, outputName) {
  const {
    fps,
    width,
    colors,
    start,
    duration
  } = options;

  const scale =
    width === "original"
      ? "scale=trunc(iw/2)*2:-2"
      : `scale='min(${width},iw)':-2:flags=lanczos`;

  const trim = [];

  if (start > 0) {
    trim.push("-ss", String(start));
  }

  if (duration > 0) {
    trim.push("-t", String(duration));
  }

  const filter =
    `fps=${fps},${scale},split[s0][s1];` +
    `[s0]palettegen=max_colors=${colors}:stats_mode=diff[p];` +
    `[s1][p]paletteuse=dither=bayer:bayer_scale=3`;

  const args = [
    "-y",
    ...trim,
    "-i", inputName,
    "-filter_complex", filter,
    "-loop", "0",
    outputName
  ];

  const code = await ffmpeg.exec(args);

  if (code !== 0) {
    throw new Error("FFmpeg ไม่สามารถแปลงวิดีโอนี้ได้");
  }

  const data = await ffmpeg.readFile(outputName);

  // คัดลอกข้อมูลออกมาเก็บใน JavaScript memory
  return new Uint8Array(data);
}

// ==========================================
// CLEANUP FFMPEG FILES
// ==========================================

async function cleanup(names) {
  if (!ffmpeg) return;

  for (const name of names) {
    try {
      await ffmpeg.deleteFile(name);
    } catch {}
  }
}

// ==========================================
// SMART AI
// LOWEST RESOLUTION + COLOR REDUCTION
// ==========================================

function smartCandidates() {
  // FPS ยึดตามที่ผู้ใช้เลือก
  const fps = Number($("smartFps")?.value) || 20;

  // เริ่มจากความละเอียดต่ำสุด
  const width = 160;

  // เริ่มสีระดับกลาง แล้วไล่ลดลง
  const colorsValues = [
    64,
    48,
    32,
    24,
    16,
    8
  ];

  return colorsValues.map((colors) => ({
    width,
    fps,
    colors
  }));
}

// ==========================================
// CONVERT
// ==========================================

async function convert() {
  if (!selectedFile || busy) return;

  busy = true;

  $("activityPanel").classList.remove("hidden");
  $("convertBtn").disabled = true;

  log("เริ่มกระบวนการแปลงวิดีโอ", "info");

  $("resultPanel").classList.add("hidden");

  const targetMB = Number($("targetSize").value);
  const targetBytes = targetMB * 1024 * 1024;

  const start = Math.max(
    0,
    Number($("startTime").value) || 0
  );

  const duration = Math.max(
    0,
    Number($("duration").value) || 0
  );

  const inputName =
    `input.${(
      selectedFile.name.split(".").pop() || "mp4"
    ).toLowerCase().replace(/[^a-z0-9]/g, "")}`;

  let best = null;
  let bestOptions = null;

  let attempts = 0;

  let tempNames = [];

  try {
    // โหลด FFmpeg
    await loadFFmpeg();

    log(
      "กำลังอ่านไฟล์และส่งเข้า FFmpeg virtual filesystem",
      "info"
    );

    setProgress(
      8,
      "กำลังเตรียมวิดีโอ",
      "กำลังอ่านไฟล์และเตรียมพื้นที่ประมวลผลในอุปกรณ์"
    );

    await ffmpeg.writeFile(
      inputName,
      new Uint8Array(await selectedFile.arrayBuffer())
    );

    tempNames = [inputName];

    const smart = $("smartMode").checked;

    let candidates;

    if (smart) {
      candidates = smartCandidates();

      log(
        `เปิด Smart AI · ล็อก FPS ที่ ${candidates[0].fps} FPS · ความละเอียด 160px`,
        "success"
      );
    } else {
      // Manual mode
      candidates = [{
        fps: Number($("fps").value),
        width: $("width").value,
        colors: Number($("colors").value)
      }];
    }

    // ======================================
    // CONVERSION LOOP
    // ======================================

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];

      const out = `output_${i}.gif`;

      attempts++;

      log(
        `รอบ ${attempts}/${candidates.length}: ` +
        `${candidate.fps} FPS · ` +
        `${candidate.width}px · ` +
        `${candidate.colors} สี`,
        "info"
      );

      $("attemptText").textContent = smart
        ? `กำลังปรับ ${i + 1}/${candidates.length} · ${candidate.fps} FPS · ${candidate.width}px · ${candidate.colors} สี`
        : "กำลังแปลงตามค่าที่กำหนด";

      const progress =
        12 + (i / candidates.length) * 82;

      setProgress(
        progress,
        "กำลังปรับขนาด GIF",
        smart
          ? "กำลังลดจำนวนสี โดยรักษา FPS และความละเอียดที่กำหนด"
          : "กำลังแปลงตามค่าที่กำหนด"
      );

      progressBase = progress;

      progressSpan = smart
        ? 82 / candidates.length
        : 82;

      let bytes;

      try {
        bytes = await makeGif(
          inputName,
          {
            ...candidate,
            start,
            duration
          },
          out
        );

        const withinTarget = bytes.length <= targetBytes;

        log(
          `ผลรอบ ${attempts}: ${prettySize(bytes.length)}`,
          withinTarget ? "success" : "warn"
        );

        // เก็บไฟล์ที่ดีที่สุด
        if (
          !best ||
          (
            withinTarget &&
            best.bytes.length > targetBytes
          ) ||
          (
            withinTarget === (best.bytes.length <= targetBytes) &&
            (
              withinTarget
                ? bytes.length > best.bytes.length
                : bytes.length < best.bytes.length
            )
          )
        ) {
          best = {
            bytes: new Uint8Array(bytes)
          };

          bestOptions = candidate;
        }

        // ถ้าได้ขนาดตามเป้าหมายแล้ว หยุดทันที
        if (smart && withinTarget) {
          log(
            `ได้ขนาดตามเป้าหมายแล้ว · ใช้ ${candidate.colors} สี`,
            "success"
          );

          break;
        }

      } finally {
        // ลบไฟล์ทดลองออกจาก FFmpeg MEMFS
        await cleanup([out]);
      }

      // Manual mode แปลงเพียงรอบเดียว
      if (!smart) {
        break;
      }
    }

    // ======================================
    // CHECK RESULT
    // ======================================

    if (!best) {
      throw new Error("ไม่สามารถสร้าง GIF ได้");
    }

    const blob = new Blob(
      [best.bytes],
      { type: "image/gif" }
    );

    if (outputUrl) {
      URL.revokeObjectURL(outputUrl);
    }

    outputUrl = URL.createObjectURL(blob);

    // ======================================
    // DISPLAY RESULT
    // ======================================

    $("gifPreview").src = outputUrl;

    $("downloadBtn").href = outputUrl;

    $("downloadBtn").download =
      `${safeName(selectedFile.name)}.gif`;

    $("actualSize").textContent =
      prettySize(blob.size);

    $("goalSize").textContent =
      `${targetMB} MB`;

    $("qualityInfo").textContent =
      `${bestOptions.fps} FPS · ${bestOptions.width}px`;

    const within = blob.size <= targetBytes;

    $("resultSummary").textContent = within
      ? "ได้ขนาดไม่เกินเป้าหมายที่เลือก"
      : "แปลงสำเร็จ แต่ไฟล์ใหญ่กว่าเป้าหมาย";

    $("resultNote").textContent = within
      ? `ใช้ ${bestOptions.colors} สี · ทดลอง ${attempts} รอบ · รักษา FPS ตามที่เลือก`
      : `ยังเกินเป้าหมาย ${prettySize(blob.size - targetBytes)} · ระบบไม่ลด FPS อัตโนมัติ · ใช้ ${bestOptions.colors} สี`;

    $("summaryName").textContent =
      `${safeName(selectedFile.name)}.gif`;

    const originalWidth =
      $("videoPreview").videoWidth;

    $("summaryResolution").textContent =
      `${bestOptions.width === "original"
        ? originalWidth
        : Math.min(
            Number(bestOptions.width),
            originalWidth || Number(bestOptions.width)
          )} px`;

    $("summaryFps").textContent =
      `${bestOptions.fps} FPS`;

    $("summaryColors").textContent =
      `${bestOptions.colors} สี`;

    $("summaryBytes").textContent =
      prettySize(blob.size);

    $("summaryTarget").textContent = within
      ? "ผ่าน · ไม่เกินเป้าหมาย"
      : `เกิน ${prettySize(blob.size - targetBytes)}`;

    $("resultPanel").classList.remove("hidden");

    log(
      `เสร็จสมบูรณ์: ${prettySize(blob.size)} · ${attempts} รอบ`,
      "success"
    );

    setProgress(
      100,
      "เสร็จเรียบร้อย",
      "สร้าง GIF สำเร็จแล้ว"
    );

    $("attemptText").textContent = "";

    $("resultPanel").scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (err) {
    console.error(err);

    toast(err?.message || "เกิดข้อผิดพลาดในการแปลงไฟล์");

    log(
      `เกิดข้อผิดพลาด: ${err?.message || err}`,
      "error"
    );

    $("engineStatus").textContent = "CHECK LOG";

    setProgress(
      0,
      "แปลงไม่สำเร็จ",
      "ตรวจสอบไฟล์วิดีโอและการเชื่อมต่ออินเทอร์เน็ต แล้วลองอีกครั้ง"
    );

  } finally {
    // ลบไฟล์ต้นฉบับออกจาก FFmpeg
    await cleanup([inputName, ...tempNames]);

    busy = false;

    $("convertBtn").disabled = !selectedFile;
  }
}

// ==========================================
// EVENTS
// ==========================================

$("convertBtn").addEventListener("click", convert);

// ==========================================
// RELEASE OBJECT URLS
// ==========================================

window.addEventListener("beforeunload", () => {
  if (inputUrl) {
    URL.revokeObjectURL(inputUrl);
  }

  if (outputUrl) {
    URL.revokeObjectURL(outputUrl);
  }
});
