const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false, // 允许加载本地资源
    },
    autoHideMenuBar: true,
  });

  // 更加健壮的路径解析
  const indexPath = path.join(__dirname, 'dist', 'index.html');
  
  if (app.isPackaged) {
    win.loadFile(indexPath).catch(err => {
      console.error('Failed to load file:', err);
    });
  } else {
    win.loadURL('http://localhost:3000');
  }

  // 调试用：如果还是空白，可以看到报错
  // win.webContents.openDevTools();
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
