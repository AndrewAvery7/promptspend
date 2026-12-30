// Stands in for wrangler: `r2 object put|get|delete <bucket>/<key>` on a folder.
const fs = require('node:fs');
const path = require('node:path');
const [verb, target, ...rest] = process.argv.slice(4);
const file = path.join(process.env.FAKE_R2, target.slice(target.indexOf('/') + 1));
const option = (name) => rest[rest.indexOf(name) + 1];
if (verb === 'put') {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(option('--file'), file);
  fs.writeFileSync(`${file}.type`, option('--content-type'));
} else if (verb === 'get') {
  if (!fs.existsSync(file)) {
    console.error('The specified key does not exist.');
    process.exit(1);
  }
  fs.copyFileSync(file, option('--file'));
} else if (verb === 'delete') fs.rmSync(file, { force: true });
else process.exit(64);
