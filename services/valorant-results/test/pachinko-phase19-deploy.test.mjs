import test from 'node:test';
import assert from 'node:assert/strict';
import {deploymentConfig} from '../scripts/live-settings.mjs';

const bindings = [
  {name:'DB',type:'d1',id:'12345678-1234-1234-1234-123456789012'},
  {name:'HENRIK_API_KEY',type:'secret_text'},
  {name:'DISCORD_WEBHOOK_URL',type:'secret_text'},
];
const schedule = [{cron:'* * * * *'}];
const readConfig = (...extra) => deploymentConfig({
  compatibility_date:'2026-11-29',
  bindings:[...bindings,...extra],
},schedule,'valorant-results');
const plainMode = text => ({name:'KP_PACHINKO_MODE',type:'plain_text',text});

test('preserves an absent or explicitly disabled Pachinko binding', () => {
  assert.equal(Object.hasOwn(readConfig().vars,'KP_PACHINKO_MODE'),false);
  assert.equal(readConfig(plainMode('')).vars.KP_PACHINKO_MODE,'');
  assert.equal(readConfig(plainMode('off')).vars.KP_PACHINKO_MODE,'off');
});

test('refuses an enabled or unverifiable Pachinko mode without exposing the binding value', () => {
  for (const binding of [
    plainMode('active'),plainMode('drain'),plainMode('unexpected'),
    {name:'KP_PACHINKO_MODE',type:'secret_text'},
  ]) {
    assert.throws(() => readConfig(binding), {
      message:'Pachinko must remain OFF for the production deployment',
    });
  }
});
