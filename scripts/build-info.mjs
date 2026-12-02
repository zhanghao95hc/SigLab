import fs from 'node:fs';
import path from 'node:path';
import { projectRoot, sourceFingerprint } from './build-manifest.mjs';
const { buildId } = sourceFingerprint();
const version = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(projectRoot, 'src/buildInfo.ts'), "// Generated from source content before each production build.\nexport const buildId = '" + buildId + "';\nexport const courseVersion = '" + version + "';\n");
console.log('Signal Lab ' + version + ' · ' + buildId);
