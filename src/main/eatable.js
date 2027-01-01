// What a pet does not eat, even if somebody drops it there by mistake: a whole disk, what belongs to the system, programs, and
// the folders that everything else lies in. What lies in those folders is fine.
const path = require('path');

const SYSTEM = {
  win32: ['C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)', 'C:\\ProgramData'],
  darwin: ['/System', '/Library', '/Applications', '/usr', '/bin', '/sbin', '/opt', '/etc', '/private/etc'],
  linux: ['/usr', '/bin', '/sbin', '/lib', '/lib64', '/etc', '/boot', '/opt', '/proc', '/sys', '/dev']
};
// Every folder in one of these is a disk, or the files of somebody's account.
const SHELVES = { win32: [], darwin: ['/Volumes', '~/Library/CloudStorage', '~/Library/Mobile Documents'], linux: ['/mnt', '/media', '/run/media'] };

// kept = folders that stay, and so does all that they lie in: the home folder, the desktop, documents, ...
// whole = folders that stay with everything in them: where this program is
function eatable(file, { home, kept = [], whole = [] }, platform = process.platform) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  if (typeof file !== 'string' || !p.isAbsolute(file) || /^\\\\[?.]\\/.test(file)) return false; // (\\?\C:\... is another way to write C:\...)
  const plain = (f) => (platform === 'linux' ? p.resolve(f) : p.resolve(f).toLowerCase()); // where C and c are the same
  const at = plain(file), within = (f, dir) => f === dir || f.startsWith(dir.endsWith(p.sep) ? dir : dir + p.sep);
  const real = (list) => list.filter((f) => typeof f === 'string' && f && p.isAbsolute(f)).map(plain);
  if (at === p.parse(at).root) return false;
  if (real([home, ...kept]).some((dir) => within(dir, at))) return false;
  if (real([...SYSTEM[platform], ...whole]).some((dir) => within(at, dir) || within(dir, at))) return false;
  const shelves = [p.dirname(home), ...SHELVES[platform].map((f) => f.replace('~', home))]; // the homes of others, too
  return !real(shelves).some((dir) => at === dir || p.dirname(at) === dir);
}

module.exports = { eatable };
