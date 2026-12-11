import { ESPLoader, Transport } from './esptool.js';

const FIRMWARE_SHA256 = '38f30640b48b4ab49805fe1ce17265887c79655cc9a2686d351d34da5d79105f';
const FLASH_SIZE = 0x1000000; // 16MB
const $ = (id) => document.getElementById(id);
const logEl = $('log');
const log = (s) => { logEl.textContent += s; logEl.scrollTop = logEl.scrollHeight; };
const terminal = { clean() {}, writeLine: (s) => log(s + '\n'), write: (s) => log(s) };

let loader = null;
let backedUp = false;

const key = new URLSearchParams(location.search).get('k');
{
  $('server').textContent = key ? `${location.origin}/d/${key}` : location.origin;
  $('copy').hidden = false;
  $('copy').onclick = async () => { await navigator.clipboard.writeText($('server').textContent); $('copy').textContent = '已复制'; };
}

if (!('serial' in navigator)) {
  $('unsupported').hidden = false;
  $('connect').disabled = true;
}

function refresh() {
  const on = !!loader;
  $('backup').disabled = !on;
  $('flash').disabled = !on || !(backedUp || $('skip').checked);
  $('restore').disabled = !on || !$('restoreFile').files.length;
}
$('skip').onchange = refresh;
$('restoreFile').onchange = refresh;

function busy(fn) {
  return async () => {
    const buttons = [...document.querySelectorAll('button')];
    const was = buttons.map((b) => b.disabled);
    buttons.forEach((b) => { b.disabled = true; });
    try { await fn(); } finally { buttons.forEach((b, i) => { b.disabled = was[i]; }); refresh(); }
  };
}
const say = (id, text, cls = '') => { $(id).textContent = text; $(id).className = 'hint ' + cls; };

$('connect').onclick = busy(async () => {
  try {
    const port = await navigator.serial.requestPort();
    loader = new ESPLoader({ transport: new Transport(port, false), baudrate: 460800, terminal });
    const chip = await loader.main();
    if (!/ESP32-S3/i.test(chip)) {
      say('chip', `连上的是 ${chip}，不是 NOTE4C 用的 ESP32-S3，已停止。`, 'bad');
      loader = null;
      return;
    }
    say('chip', `已连接：${chip}`, 'ok');
  } catch (e) {
    loader = null;
    say('chip', `没连上：${e.message || e}。请按上面的提示让设备进入下载模式后再试。`, 'bad');
  }
});

$('backup').onclick = busy(async () => {
  const bar = $('backupBar');
  bar.hidden = false; bar.value = 0;
  try {
    const CHUNK = 0x100000;
    const parts = [];
    for (let addr = 0; addr < FLASH_SIZE; addr += CHUNK) {
      parts.push(await loader.readFlash(addr, CHUNK, (_p, got) => { bar.value = (addr + got) / FLASH_SIZE; }));
      say('backupMsg', `正在读取… ${Math.round((addr + CHUNK) / FLASH_SIZE * 100)}%`);
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(parts, { type: 'application/octet-stream' }));
    a.download = 'note4c-original-16mb.bin';
    a.click();
    backedUp = true;
    say('backupMsg', '备份完成，文件 note4c-original-16mb.bin 已下载，请确认它是 16MB 并保存好。', 'ok');
  } catch (e) {
    say('backupMsg', `备份失败：${e.message || e}。可以重新连接后再试一次。`, 'bad');
  }
});

async function write(data, barId, msgId) {
  const bar = $(barId);
  bar.hidden = false; bar.value = 0;
  await loader.writeFlash({
    fileArray: [{ data, address: 0 }],
    flashSize: 'keep', flashMode: 'keep', flashFreq: 'keep',
    eraseAll: false, compress: true,
    reportProgress: (_i, written, total) => { bar.value = written / total; say(msgId, `正在写入… ${Math.round(written / total * 100)}%`); },
  });
  await loader.after('hard_reset');
}

$('flash').onclick = busy(async () => {
  try {
    say('flashMsg', '正在下载并核对固件…');
    const buf = await (await fetch('./firmware.bin', { cache: 'no-store' })).arrayBuffer();
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (digest !== FIRMWARE_SHA256) { say('flashMsg', '固件文件校验不通过，已停止，没有写入任何内容。', 'bad'); return; }
    await write(new Uint8Array(buf), 'flashBar', 'flashMsg');
    say('flashMsg', '刷好了！设备正在重启，请继续第 4 步。', 'ok');
  } catch (e) {
    say('flashMsg', `刷入失败：${e.message || e}。设备没坏，重新进入下载模式后可以再刷，或用备份恢复。`, 'bad');
  }
});

$('restore').onclick = busy(async () => {
  try {
    const file = $('restoreFile').files[0];
    if (file.size !== FLASH_SIZE) { say('restoreMsg', '这个文件不是 16MB 的完整备份，已停止。', 'bad'); return; }
    if (!confirm('把备份写回设备，现在的固件和设置会被覆盖。继续吗？')) return;
    await write(new Uint8Array(await file.arrayBuffer()), 'restoreBar', 'restoreMsg');
    say('restoreMsg', '已恢复原厂固件，设备正在重启。', 'ok');
  } catch (e) {
    say('restoreMsg', `恢复失败：${e.message || e}`, 'bad');
  }
});

// ---- 看设备启动日志：普通串口，115200。用 RTS 拉一下复位，让它从头启动 ----
let monPort = null, monReader = null;
async function monClose() {
  try { if (monReader) await monReader.cancel(); } catch {}
  try { if (monPort) await monPort.close(); } catch {}
  monPort = null; monReader = null;
  $('monStop').hidden = true; $('mon').disabled = false;
}
$('monStop').onclick = monClose;
$('monCopy').onclick = async () => { await navigator.clipboard.writeText($('monLog').textContent); $('monCopy').textContent = '已复制'; };
$('mon').onclick = async () => {
  const box = $('monLog');
  try {
    if (loader) { try { await loader.transport.disconnect(); } catch {} loader = null; say('chip', ''); refresh(); }
    monPort = await navigator.serial.requestPort();
    await monPort.open({ baudRate: 115200 });
    box.hidden = false; box.textContent = ''; $('monCopy').hidden = false; $('monCopy').textContent = '复制日志';
    $('monStop').hidden = false; $('mon').disabled = true;
    try {
      await monPort.setSignals({ dataTerminalReady: false, requestToSend: true });
      await new Promise((r) => setTimeout(r, 120));
      await monPort.setSignals({ dataTerminalReady: false, requestToSend: false });
    } catch {}
    const dec = new TextDecoder();
    monReader = monPort.readable.getReader();
    for (;;) {
      const { value, done } = await monReader.read();
      if (done) break;
      box.textContent = (box.textContent + dec.decode(value, { stream: true })).slice(-60000);
      box.scrollTop = box.scrollHeight;
    }
  } catch (e) {
    box.hidden = false;
    box.textContent += `\n[连接断开或没连上：${e.message || e}。设备重启时断开是正常的，再点一次按钮重新连。]\n`;
  }
  try { if (monReader) monReader.releaseLock(); } catch {}
  await monClose();
};
