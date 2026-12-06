'use strict';
// 업무 체크리스트 - Electron 메인 프로세스
// 네트워크 통신 없음. 데이터는 로컬 JSON 파일에만 저장한다.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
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

function createWindow() {
  const win = new BrowserWindow({
    width: 980,
    height: 860,
    minWidth: 560,
    minHeight: 500,
    title: '업무 체크리스트',
    backgroundColor: '#f6f7f9',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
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
  win.loadFile(path.join(__dirname, 'index.html'));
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

    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}
