const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/content/content-script.js'), 'utf8');
const start = source.indexOf('  let attachmentBusy = false;');
const end = source.indexOf('  function createMaterialThumbnailStrip', start);

function setup(sendMessage, preview = true) {
  const statuses = [];
  const editor = {closest: () => ({}), getAttribute: () => 'test chat'};
  const context = vm.createContext({
    getEditor: () => editor,
    document: {querySelector: () => ({}), getElementById: () => null},
    chrome: {runtime: {sendMessage}}, MATERIAL_DOCK_ID: 'dock',
    snapshotWhatsAppAttachmentPreview: () => new WeakSet(),
    waitForWhatsAppAttachmentPreview: async () => preview,
    setStatus: (...args) => statuses.push(args), describeCaughtError: e => e.message
  });
  vm.runInContext(source.slice(start, end), context);
  return {run: context.attachFilesToWhatsApp, statuses};
}

test('duplicate clicks are blocked until the current upload completes', async () => {
  let resolve;
  let calls = 0;
  const f = setup(() => { calls++; return new Promise(r => {resolve = r;}); });
  const pending = f.run([{}], 'image');
  assert.equal(await f.run([{}], 'image'), false);
  assert.equal(calls, 1);
  resolve({ok:true});
  assert.equal(await pending, true);
});

test('a bridge failure releases the lock for retry', async () => {
  let calls = 0;
  const f = setup(async () => { calls++; return {ok:false, error:'menu unavailable'}; });
  assert.equal(await f.run([{}], 'image'), false);
  assert.equal(await f.run([{}], 'image'), false);
  assert.equal(calls, 2);
});

test('transferring files without preview never reports success', async () => {
  const f = setup(async () => ({ok:true}), false);
  assert.equal(await f.run([{}], 'file'), false);
  assert.equal(f.statuses.some(([text]) => text.startsWith('已打开')), false);
});
