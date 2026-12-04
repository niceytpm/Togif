// โหลด FFmpeg เฉพาะตอนเริ่มแปลง เพื่อไม่ให้ปัญหาการโหลด FFmpeg ขวางการเลือกไฟล์

const $ = (id) => document.getElementById(id);
let ffmpeg = null;
let selectedFile = null, inputUrl = null, outputUrl = null, ffmpegLoaded = false, busy = false;
let progressBase = 0, progressSpan = 100;

const log = (message, type = "info") => {
  const panel = $("activityPanel");
  panel.classList.remove("hidden");
  const row = document.createElement("div");
  row.className = `log-entry ${type}`;
  const time = document.createElement("time");
  time.textContent = new Date().toLocaleTimeString("th-TH", {hour12:false});
  const text = document.createElement("span");
  text.textContent = message;
  row.append(time, text);
  $("logList").append(row);
  while ($("logList").children.length > 120) $("logList").firstElementChild.remove();
  $("logWindow").scrollTop = $("logWindow").scrollHeight;
};
$("clearLog").addEventListener("click", () => {
  $("logList").replaceChildren();
  log("ล้างประวัติ Log แล้ว");
});

const toast = (message) => {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $("toast").classList.remove("show"), 3200);
};
const setProgress = (value, title, detail) => {
  $("progressPanel").classList.remove("hidden");
  $("progressBar").style.width = `${Math.max(0, Math.min(100, value))}%`;
  $("progressPercent").textContent = `${Math.round(value)}%`;
  if (title) $("progressTitle").textContent = title;
  if (detail !== undefined) $("progressText").textContent = detail;
};
const prettySize = (bytes) => bytes >= 1048576 ? `${(bytes/1048576).toFixed(2)} MB` : `${(bytes/1024).toFixed(0)} KB`;
const safeName = (name) => name.replace(/[^\w.-]+/g, "_").replace(/\.[^.]+$/, "") || "video";

function chooseFile(file) {
  if (!file) return;
  if (file.type && !file.type.startsWith("video/") && !/\.(mp4|mov|mkv|avi|webm|m4v|mpeg|mpg|3gp|wmv|flv)$/i.test(file.name)) {
    toast("ไฟล์นี้อาจไม่ใช่วิดีโอ กรุณาเลือกไฟล์วิดีโอ");
    return;
  }
  selectedFile = file;
  log(`เลือกไฟล์: ${file.name} (${prettySize(file.size)})`, "success");
  if (inputUrl) URL.revokeObjectURL(inputUrl);
  inputUrl = URL.createObjectURL(file);
  $("fileName").textContent = file.name;
  $("fileMeta").textContent = `${prettySize(file.size)} · ${file.type || "video file"}`;
  $("fileInfo").classList.remove("hidden");
  $("videoPreview").src = inputUrl;
  $("videoPreview").onloadedmetadata = () => log(`ข้อมูลวิดีโอ: ${$("videoPreview").videoWidth}×${$("videoPreview").videoHeight} px · ${Number.isFinite($("videoPreview").duration) ? $("videoPreview").duration.toFixed(2) + " วินาที" : "ไม่ทราบความยาว"}`, "info");
  $("videoPreview").classList.remove("hidden");
  $("dropZone").classList.add("hidden");
  $("convertBtn").disabled = false;
  $("resultPanel").classList.add("hidden");
  $("progressPanel").classList.add("hidden");
}
$("fileInput").addEventListener("change", e => chooseFile(e.target.files[0]));
$("removeFile").addEventListener("click", () => {
  selectedFile = null;
  $("fileInput").value = "";
  $("fileInfo").classList.add("hidden");
  $("videoPreview").classList.add("hidden");
  $("videoPreview").removeAttribute("src");
  $("dropZone").classList.remove("hidden");
  $("convertBtn").disabled = true;
});
["dragenter","dragover"].forEach(evt => $("dropZone").addEventListener(evt, e => {e.preventDefault();$("dropZone").classList.add("dragover");}));
["dragleave","drop"].forEach(evt => $("dropZone").addEventListener(evt, e => {e.preventDefault();$("dropZone").classList.remove("dragover");}));
$("dropZone").addEventListener("drop", e => chooseFile(e.dataTransfer.files[0]));

document.querySelectorAll(".size-grid button").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll(".size-grid button").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  $("targetSize").value = btn.dataset.size;
}));
document.querySelector('[data-size="5"]').classList.add("active");
$("smartMode").addEventListener("change", () => $("manualSettings").classList.toggle("hidden", $("smartMode").checked));
$("againBtn").addEventListener("click", () => {
  $("resultPanel").classList.add("hidden");
  $("progressPanel").classList.add("hidden");
  window.scrollTo({top: document.querySelector(".settings-panel")?.offsetTop || 0, behavior:"smooth"});
});

async function fetchAssetWithProgress(url, start, end, label, mimeType) {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`);
  const total = Number(response.headers.get("content-length")) || 0;

  // Safari บางกรณีไม่เปิดเผย Content-Length: แสดงสถานะเป็นช่วงแทนการเดาเปอร์เซ็นต์
  if (!response.body || !response.body.getReader) {
    setProgress(start, label, "กำลังดาวน์โหลดไฟล์...");
    const blob = await response.blob();
    setProgress(end, label, `ดาวน์โหลดแล้ว ${prettySize(blob.size)}`);
    return URL.createObjectURL(new Blob([blob], { type: mimeType }));
  }

  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    if (total > 0) {
      const ratio = Math.min(1, received / total);
      const percent = start + (end - start) * ratio;
      setProgress(percent, label, `${prettySize(received)}${total ? ` / ${prettySize(total)}` : ""}`);
    } else {
      setProgress(start, label, `ดาวน์โหลดแล้ว ${prettySize(received)} · กำลังรับข้อมูล`);
    }
  }
  const blob = new Blob(chunks, { type: mimeType });
  setProgress(end, label, `ดาวน์โหลดครบ ${prettySize(blob.size)}`);
  return URL.createObjectURL(blob);
}

async function loadFFmpeg() {
  if (ffmpegLoaded) return;
  setProgress(1, "กำลังเตรียม FFmpeg", "กำลังโหลดตัวแปลงจากไฟล์ในเว็บไซต์");
  $("engineStatus").textContent = "ENGINE INITIALIZING";
  log("เริ่มโหลด FFmpeg แบบแสดงเปอร์เซ็นต์ดาวน์โหลด", "info");
  let coreBlobURL = null, wasmBlobURL = null;
  try {
    const module = await import("./vendor/ffmpeg/esm/index.js");
    const FFmpegClass = module.FFmpeg;
    if (!FFmpegClass) throw new Error("ไม่พบโมดูล FFmpeg ในโฟลเดอร์ vendor");
    ffmpeg = new FFmpegClass();

    ffmpeg.on("progress", ({ progress }) => {
      if (!Number.isFinite(progress)) return;
      setProgress(progressBase + Math.max(0, Math.min(1, progress)) * progressSpan,
        "กำลังแปลงวิดีโอ", "ความคืบหน้าการประมวลผล GIF");
    });
    ffmpeg.on("log", ({ message }) => {
      if (message && /error|failed|invalid|deprecated/i.test(message))
        log(message.slice(0, 220), "warn");
    });

    const coreURL = new URL("./vendor/core/umd/ffmpeg-core.js", import.meta.url).href;
    const wasmURL = new URL("./vendor/core/umd/ffmpeg-core.wasm", import.meta.url).href;

    log("กำลังดาวน์โหลด FFmpeg Core (JavaScript)", "info");
    coreBlobURL = await fetchAssetWithProgress(coreURL, 2, 7,
      "ดาวน์โหลด FFmpeg Core", "text/javascript");

    log("กำลังดาวน์โหลด WebAssembly (WASM)", "info");
    wasmBlobURL = await fetchAssetWithProgress(wasmURL, 7, 92,
      "ดาวน์โหลด FFmpeg WASM", "application/wasm");

    setProgress(95, "กำลังเริ่มต้น FFmpeg", "ดาวน์โหลดครบแล้ว · กำลังเตรียม WebAssembly");
    log("ดาวน์โหลดไฟล์ FFmpeg ครบแล้ว กำลังเริ่มต้น Engine", "success");
    await ffmpeg.load({ coreURL: coreBlobURL, wasmURL: wasmBlobURL });

    setProgress(100, "FFmpeg พร้อมใช้งาน", "โหลด Core และ WASM สำเร็จแล้ว");
    ffmpegLoaded = true;
    $("engineStatus").textContent = "ENGINE ONLINE";
    log("FFmpeg พร้อมใช้งานแล้ว · Core และ WASM โหลดสำเร็จ", "success");
  } catch (error) {
    $("engineStatus").textContent = "ENGINE ERROR";
    log(`โหลด FFmpeg ไม่สำเร็จ: ${error?.message || error}`, "error");
    ffmpeg = null;
    console.error("FFmpeg load failed:", error);
    throw new Error(`โหลด FFmpeg ไม่สำเร็จ: ${error?.message || error}`);
  } finally {
    if (coreBlobURL) URL.revokeObjectURL(coreBlobURL);
    if (wasmBlobURL) URL.revokeObjectURL(wasmBlobURL);
  }
}
async function makeGif(inputName, options, outputName) {
  const {fps,width,colors,start,duration} = options;
  const scale = width === "original" ? "scale=trunc(iw/2)*2:-2" : `scale='min(${width},iw)':-2:flags=lanczos`;
  const trim = [];
  if (start > 0) trim.push("-ss", String(start));
  if (duration > 0) trim.push("-t", String(duration));
  const filter = `fps=${fps},${scale},split[s0][s1];[s0]palettegen=max_colors=${colors}:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
  const args = ["-y", ...trim, "-i", inputName, "-filter_complex", filter, "-loop", "0", outputName];
  const code = await ffmpeg.exec(args);
  if (code !== 0) throw new Error("FFmpeg ไม่สามารถแปลงวิดีโอนี้ได้");
  const data = await ffmpeg.readFile(outputName);
  return new Uint8Array(data);
}
async function cleanup(names) {
  for (const name of names) { try { await ffmpeg.deleteFile(name); } catch {} }
}
function smartCandidates() {
  // Highest quality first; reduce temporal detail, then dimensions and palette size.
  const widths = [640,560,480,400,320,240];
  const fpsValues = [15,12,10,8,6,5,4];
  const colorsValues = [256,192,128,96,64,48,32];
  const list = [];
  for (const width of widths) for (const fps of fpsValues) for (const colors of colorsValues) {
    list.push({width,fps,colors});
  }
  // Use a compact, staged search rather than trying every combination.
  return [
    {width:640,fps:15,colors:256},{width:640,fps:12,colors:256},{width:560,fps:12,colors:256},
    {width:560,fps:10,colors:192},{width:480,fps:10,colors:192},{width:480,fps:8,colors:128},
    {width:400,fps:8,colors:128},{width:400,fps:6,colors:96},{width:320,fps:6,colors:96},
    {width:320,fps:5,colors:64},{width:240,fps:5,colors:64},{width:240,fps:4,colors:32}
  ];
}
async function convert() {
  if (!selectedFile || busy) return;
  busy = true;
  $("activityPanel").classList.remove("hidden");
  $("convertBtn").disabled = true;
  log("เริ่มกระบวนการแปลงวิดีโอ", "info");
  $("resultPanel").classList.add("hidden");
  const targetMB = Number($("targetSize").value);
  const targetBytes = targetMB * 1024 * 1024;
  const start = Math.max(0, Number($("startTime").value) || 0);
  const duration = Math.max(0, Number($("duration").value) || 0);
  const inputName = `input.${(selectedFile.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g,"")}`;
  const tempNames = [inputName];
  let best = null, bestOptions = null, attempts = 0;
  try {
    await loadFFmpeg();
    log("กำลังอ่านไฟล์และส่งเข้า FFmpeg virtual filesystem", "info");
    setProgress(8, "กำลังเตรียมวิดีโอ", "กำลังอ่านไฟล์และเตรียมพื้นที่ประมวลผลในอุปกรณ์");
    await ffmpeg.writeFile(inputName, new Uint8Array(await selectedFile.arrayBuffer()));
    const smart = $("smartMode").checked;
    let candidates;
    if (smart) candidates = smartCandidates();
    else candidates = [{fps:Number($("fps").value),width:$("width").value,colors:Number($("colors").value)}];
    for (let i=0; i<candidates.length; i++) {
      const candidate = candidates[i];
      const out = `output_${i}.gif`;
      tempNames.push(out);
      attempts++;
      log(`รอบ ${attempts}/${candidates.length}: ${candidate.fps} FPS · ${candidate.width}px · ${candidate.colors} สี`, "info");
      $("attemptText").textContent = smart ? `กำลังทดสอบคุณภาพ ${i+1}/${candidates.length} · ${candidate.fps} FPS · ${candidate.width}px · ${candidate.colors} สี` : "กำลังแปลงตามค่าที่กำหนด";
      setProgress(12 + (i/candidates.length)*82, "กำลังปรับขนาด GIF", "ระบบกำลังทดลองค่าที่เหมาะสมเพื่อให้ไฟล์ไม่เกินขนาดเป้าหมาย");
      progressBase = 12 + (i/candidates.length)*82;
      progressSpan = smart ? 82/candidates.length : 82;
      const bytes = await makeGif(inputName,{...candidate,start,duration},out);
      log(`ผลรอบ ${attempts}: ${prettySize(bytes.length)}`, bytes.length <= targetBytes ? "success" : "warn");
      if (!best || (bytes.length <= targetBytes && bytes.length > best.bytes.length) || (best.bytes.length > targetBytes && bytes.length < best.bytes.length)) {
        best = {bytes,name:out};
        bestOptions = candidate;
      }
      if (bytes.length <= targetBytes) break;
      if (!smart) break;
    }
    if (!best) throw new Error("ไม่สามารถสร้าง GIF ได้");
    const blob = new Blob([best.bytes],{type:"image/gif"});
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    outputUrl = URL.createObjectURL(blob);
    $("gifPreview").src = outputUrl;
    $("downloadBtn").href = outputUrl;
    $("downloadBtn").download = `${safeName(selectedFile.name)}.gif`;
    $("actualSize").textContent = prettySize(blob.size);
    $("goalSize").textContent = `${targetMB} MB`;
    $("qualityInfo").textContent = `${bestOptions.fps} FPS · ${bestOptions.width}px`;
    const within = blob.size <= targetBytes;
    $("resultSummary").textContent = within ? "ได้ขนาดไม่เกินเป้าหมายที่เลือก" : "แปลงสำเร็จ แต่ไฟล์ใหญ่กว่าเป้าหมาย";
    $("resultNote").textContent = within
      ? `ใช้ ${bestOptions.colors} สี · ทดลอง ${attempts} รอบ · ไฟล์อยู่ในอุปกรณ์ของคุณ`
      : `ลองลดช่วงเวลาคลิป หรือเลือกขนาดเป้าหมายที่ใหญ่ขึ้น ไฟล์นี้ยังเกินเป้าหมาย ${prettySize(blob.size-targetBytes)} · ใช้ ${bestOptions.colors} สี`;
    $("summaryName").textContent = `${safeName(selectedFile.name)}.gif`;
    $("summaryResolution").textContent = `${bestOptions.width === "original" ? $("videoPreview").videoWidth : Math.min(Number(bestOptions.width), $("videoPreview").videoWidth || Number(bestOptions.width))} px`;
    $("summaryFps").textContent = `${bestOptions.fps} FPS`;
    $("summaryColors").textContent = `${bestOptions.colors} สี`;
    $("summaryBytes").textContent = prettySize(blob.size);
    $("summaryTarget").textContent = within ? "ผ่าน · ไม่เกินเป้าหมาย" : `เกิน ${prettySize(blob.size-targetBytes)}`;
    $("resultPanel").classList.remove("hidden");
    log(`เสร็จสมบูรณ์: ${prettySize(blob.size)} · ${attempts} รอบ`, "success");
    setProgress(100,"เสร็จเรียบร้อย","สร้าง GIF สำเร็จแล้ว");
    $("attemptText").textContent = "";
    $("resultPanel").scrollIntoView({behavior:"smooth",block:"start"});
  } catch (err) {
    console.error(err);
    toast(err?.message || "เกิดข้อผิดพลาดในการแปลงไฟล์");
    log(`เกิดข้อผิดพลาด: ${err?.message || err}`, "error");
    $("engineStatus").textContent = "CHECK LOG";
    setProgress(0,"แปลงไม่สำเร็จ","ตรวจสอบไฟล์วิดีโอและการเชื่อมต่ออินเทอร์เน็ต แล้วลองอีกครั้ง");
  } finally {
    await cleanup(tempNames);
    busy = false;
    $("convertBtn").disabled = !selectedFile;
  }
}
$("convertBtn").addEventListener("click", convert);
window.addEventListener("beforeunload", () => {
  if (inputUrl) URL.revokeObjectURL(inputUrl);
  if (outputUrl) URL.revokeObjectURL(outputUrl);
});
