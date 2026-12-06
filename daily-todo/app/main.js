'use strict';
// 업무 체크리스트 - Electron 메인 프로세스
// 네트워크 통신 없음. 데이터는 로컬 JSON 파일에만 저장한다.
const { app, BrowserWindow, ipcMain, shell, Menu, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const DATA_FILE = 'todo-data.json';
const BACKUP_KEEP = 30; // 일별 백업 보관 개수

// 포터블 실행: exe 옆 data 폴더에 저장(USB·개인폴더 이동 가능).
// 쓰기 권한이 없으면 사용자 AppData 폴더로 대체.
function resolveDataDir() {
  const candidates = [];
  const exeName = path.basename(process.execPath).toLowerCase();
  if (!exeName.startsWith('electron')) { // 개발 실행(electron 바이너리)이 아닐 때만
    candidates.push(path.join(path.dirname(process.execPath), 'data'));
  }
  candidates.push(path.join(app.getPath('appData'), 'DailyTodo', 'data'));
  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, '.write-test');
      fs.writeFileSync(probe, 'ok');
      fs.unlinkSync(probe);
      return dir;
    } catch (_) { /* 다음 후보 */ }
  }
  throw new Error('데이터 폴더를 만들 수 없습니다.');
}

let dataDir;
let dataPath;
let backupDir;

function todayKey() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function loadData() {
  for (const file of [dataPath, dataPath + '.bak']) {
    try {
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (_) { /* 손상 시 .bak 시도 */ }
  }
  return null;
}

function rotateBackups() {
  try {
    const target = path.join(backupDir, `todo-${todayKey()}.json`);
    if (!fs.existsSync(target) && fs.existsSync(dataPath)) {
      fs.copyFileSync(dataPath, target);
    }
    const files = fs.readdirSync(backupDir).filter((f) => /^todo-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
    while (files.length > BACKUP_KEEP) fs.unlinkSync(path.join(backupDir, files.shift()));
  } catch (_) { /* 백업 실패는 저장을 막지 않음 */ }
}

function saveData(data) {
  rotateBackups();
  const json = JSON.stringify(data, null, 1);
  const tmp = dataPath + '.tmp';
  fs.writeFileSync(tmp, json, 'utf8');
  if (fs.existsSync(dataPath)) fs.copyFileSync(dataPath, dataPath + '.bak');
  fs.renameSync(tmp, dataPath);
  return true;
}

// 창 위치·크기·항상 위 상태 기억 (data/window.json)
function loadWinState() {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, 'window.json'), 'utf8')); } catch (_) { return {}; }
}
function saveWinState(win) {
  try {
    const st = { bounds: win.getNormalBounds(), alwaysOnTop: win.isAlwaysOnTop() };
    fs.writeFileSync(path.join(dataDir, 'window.json'), JSON.stringify(st));
  } catch (_) { /* 무시 */ }
}
function visibleBounds(b) {
  // 모니터 구성이 바뀌어 화면 밖에 놓이는 경우 기본 위치로
  if (!b || typeof b.x !== 'number') return null;
  const ok = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x + 60 > a.x && b.x < a.x + a.width - 60 && b.y >= a.y - 10 && b.y < a.y + a.height - 40;
  });
  return ok ? b : null;
}

function createWindow() {
  const st = loadWinState();
  const b = visibleBounds(st.bounds);
  const win = new BrowserWindow({
    width: b ? b.width : 380,
    height: b ? b.height : 760,
    ...(b ? { x: b.x, y: b.y } : {}),
    minWidth: 300,
    minHeight: 360,
    frame: false,
    transparent: true,          // 배경 투명도(유리 효과)용
    resizable: true,
    hasShadow: true,
    alwaysOnTop: !!st.alwaysOnTop,
    title: '업무 체크리스트',
    backgroundColor: '#00000000',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  // 외부 링크·새 창 차단 (폐쇄망 전용)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i'))) {
      win.webContents.toggleDevTools();
    }
    if (input.type === 'keyDown' && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) {
      e.preventDefault();
    }
  });
  win.on('close', () => saveWinState(win));
  win.loadFile(path.join(__dirname, 'index.html'));
  return win;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    dataDir = resolveDataDir();
    dataPath = path.join(dataDir, DATA_FILE);
    backupDir = path.join(dataDir, 'backup');
    fs.mkdirSync(backupDir, { recursive: true });

    ipcMain.handle('data:load', () => loadData());
    ipcMain.handle('data:save', (_e, data) => saveData(data));
    ipcMain.handle('data:path', () => dataPath);
    ipcMain.handle('data:openFolder', () => shell.openPath(dataDir));

    const win = createWindow();
    ipcMain.handle('win:minimize', () => win.minimize());
    ipcMain.handle('win:close', () => win.close());
    ipcMain.handle('win:isPinned', () => win.isAlwaysOnTop());
    ipcMain.handle('win:getBounds', () => win.getBounds());
    ipcMain.handle('win:setSize', (_e, w, h) => {
      const b = win.getBounds();
      win.setBounds({ x: b.x, y: b.y, width: Math.max(300, Math.round(w)), height: Math.max(360, Math.round(h)) });
    });
    // 뒤 화면 흐림: Windows 11(22H2+)의 아크릴 효과. 미지원이면 false 반환
    ipcMain.handle('win:setBlur', (_e, on) => {
      if (process.platform !== 'win32' || typeof win.setBackgroundMaterial !== 'function') return false;
      try { win.setBackgroundMaterial(on ? 'acrylic' : 'none'); return true; } catch (_) { return false; }
    });
    ipcMain.handle('win:togglePin', () => { win.setAlwaysOnTop(!win.isAlwaysOnTop()); saveWinState(win); return win.isAlwaysOnTop(); });
  });

  app.on('window-all-closed', () => app.quit());
}
