// Starting together with the computer, without a window in the user's face.
const fs = require('fs');
const os = require('os');
const path = require('path');

const AT_LOGIN = '--at-login', NAME = 'com.meowcursor.app';
const PROJECT = path.resolve(__dirname, '..', '..');

class Autostart {
  constructor({ app, platform = process.platform, env = process.env, argv = process.argv, home = os.homedir() }) {
    Object.assign(this, { app, platform, env, argv, home });
  }

  // Has the computer started us, not the user?
  get byComputer() {
    return this.argv.includes(AT_LOGIN) || (this.platform === 'darwin' && !!this.app.getLoginItemSettings().wasOpenedAtLogin);
  }

  // The file to start. The single-file versions for Windows and Linux unpack themselves to another place each time and clean
  // up behind themselves; the file one has clicked on is still there tomorrow.
  get command() {
    const file = { win32: this.env.PORTABLE_EXECUTABLE_FILE, linux: this.env.APPIMAGE }[this.platform] || process.execPath;
    return [file, ...(this.app.isPackaged ? [] : [PROJECT])].map((s) => `"${s}"`);
  }
  get entry() {
    const [file, ...more] = this.command;
    return { name: NAME, path: file, args: [...more, AT_LOGIN] };
  }

  set(on) {
    try {
      if (this.platform === 'linux') this.setLinux(on);
      else if (this.platform === 'win32') {
        // Versions before 3 have left another one there, which may point to a folder that no longer exists.
        this.app.setLoginItemSettings({ openAtLogin: false, name: `electron.app.${this.app.getName()}` });
        this.app.setLoginItemSettings({ openAtLogin: on, ...this.entry });
      } else if (this.app.isPackaged) this.app.setLoginItemSettings({ openAtLogin: on });
    } catch (err) {
      console.error('[MeowCursor] Cannot change whether it starts with the computer:', err);
    }
  }

  // At every start, if the settings say that it starts with the computer: does it? The user may have switched that off in the
  // settings of the system, and then it stays off. The file may also have been moved to another folder.
  still() {
    if (!this.app.isPackaged) return true;
    try {
      if (this.platform === 'darwin') return this.app.getLoginItemSettings().openAtLogin;
      if (this.platform === 'win32') {
        const mine = (this.app.getLoginItemSettings(this.entry).launchItems || []).find((i) => i.name === NAME);
        if (mine && !mine.enabled) return false;
      } else if (!fs.existsSync(this.linuxFile) || /^(Hidden=true|X-GNOME-Autostart-enabled=false)$/m.test(fs.readFileSync(this.linuxFile, 'utf8'))) return false;
      this.set(true);
    } catch (err) {
      console.error('[MeowCursor] Cannot find out whether it starts with the computer:', err);
    }
    return true;
  }

  get linuxFile() {
    return path.join(this.env.XDG_CONFIG_HOME || path.join(this.home, '.config'), 'autostart', 'meowcursor.desktop');
  }
  setLinux(on) {
    if (!on) return fs.rmSync(this.linuxFile, { force: true });
    fs.mkdirSync(path.dirname(this.linuxFile), { recursive: true });
    const lines = ['[Desktop Entry]', 'Type=Application', 'Version=1.0', 'Name=MeowCursor', 'Comment=A pet on your pointer', `Exec=${this.command.join(' ')} ${AT_LOGIN}`, 'Terminal=false', 'Categories=Utility;', 'X-GNOME-Autostart-enabled=true', ''];
    fs.writeFileSync(this.linuxFile, lines.join('\n'), 'utf8');
  }
}

module.exports = { Autostart, NAME };
