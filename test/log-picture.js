// Pictures of a CI run where one can read only its log: with PICTURES_IN_LOG set they are printed as text, a little
// smaller. This turns a log back into pictures:
//   node test/log-picture.js <folder> < log.txt
const fs = require('fs');
const path = require('path');
const MARK = '@picture';

function inLog(file) {
  console.log('      ' + file);
  if (!process.env.PICTURES_IN_LOG) return;
  const { nativeImage } = require('electron');
  let image = nativeImage.createFromPath(file);
  if (image.getSize().width > 1600) image = image.resize({ width: 1600, quality: 'best' });
  const text = image.toJPEG(82).toString('base64'), name = path.basename(file, '.png');
  for (let i = 0; i < text.length; i += 1000) console.log(`${MARK} ${name} ${i} ${text.slice(i, i + 1000)}`);
}

function fromLog(log, folder) {
  const all = new Map();
  for (const line of log.split('\n')) {
    const [, name, at, text] = line.match(new RegExp(`${MARK} (\\S+) (\\d+) (\\S+)`)) || [];
    if (name) all.set(name, (all.get(name) || []).concat([[+at, text]]));
  }
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, parts] of all) {
    const text = parts.sort((a, b) => a[0] - b[0]).map((p) => p[1]).join('');
    fs.writeFileSync(path.join(folder, name + '.jpg'), Buffer.from(text, 'base64'));
  }
  return [...all.keys()];
}

module.exports = { inLog, fromLog };
if (require.main === module) console.log(fromLog(fs.readFileSync(0, 'utf8'), process.argv[2] || '.').join('\n'));
