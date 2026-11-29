import {mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {CUES, renderCue} from '../pachinko/art/cues.js';

const destination = process.argv[2];
if (!destination) throw new Error('Specify the output directory for offline WAV audition');
mkdirSync(destination, {recursive: true});
for (const name of Object.keys(CUES)) writeFileSync(join(destination, name + '.wav'), renderCue(name));
