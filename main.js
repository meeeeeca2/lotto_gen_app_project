'use strict';

const { app, BrowserWindow, ipcMain, net } = require('electron');
const path = require('path');
const fs = require('fs');

const STORE_FILENAME = 'lotto-keeper-data.json';

function storePath() {
  return path.join(app.getPath('userData'), STORE_FILENAME);
}

// Default shape of the persisted store.
function emptyStore() {
  return { rounds: {}, settings: {} };
}

function readStore() {
  try {
    const raw = fs.readFileSync(storePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyStore();
    if (!parsed.rounds || typeof parsed.rounds !== 'object') parsed.rounds = {};
    if (!parsed.settings || typeof parsed.settings !== 'object') parsed.settings = {};
    return parsed;
  } catch (err) {
    // Missing file or invalid JSON -> start fresh.
    return emptyStore();
  }
}

function writeStore(data) {
  const dir = app.getPath('userData');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(storePath(), JSON.stringify(data, null, 2), 'utf8');
  return true;
}

// --- IPC: persistence ------------------------------------------------------

ipcMain.handle('store:load', () => readStore());

ipcMain.handle('store:save', (_event, data) => {
  writeStore(data);
  return true;
});

// --- IPC: dhlottery fetch (DORMANT until explicit user click at runtime) ---
// Implemented per spec but never invoked during build/test.
ipcMain.handle('lotto:fetchOnline', (_event, round) => {
  return new Promise((resolve, reject) => {
    const url =
      'https://www.dhlottery.co.kr/common.do?method=getLottoNumber&drwNo=' +
      encodeURIComponent(round);
    const request = net.request(url);
    let body = '';
    request.on('response', (response) => {
      response.on('data', (chunk) => {
        body += chunk.toString();
      });
      response.on('end', () => {
        try {
          const json = JSON.parse(body);
          if (json.returnValue !== 'success') {
            reject(new Error('해당 회차 정보를 찾을 수 없습니다.'));
            return;
          }
          resolve({
            round: json.drwNo,
            date: json.drwNoDate || '',
            numbers: [
              json.drwtNo1,
              json.drwtNo2,
              json.drwtNo3,
              json.drwtNo4,
              json.drwtNo5,
              json.drwtNo6,
            ],
            bonus: json.bnusNo,
          });
        } catch (e) {
          reject(new Error('응답을 해석할 수 없습니다.'));
        }
      });
    });
    request.on('error', (e) => reject(e));
    request.end();
  });
});

function createWindow() {
  const win = new BrowserWindow({
    width: 980,
    height: 680,
    minWidth: 820,
    minHeight: 560,
    title: 'Lotto Keeper',
    backgroundColor: '#f2f3f5',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
