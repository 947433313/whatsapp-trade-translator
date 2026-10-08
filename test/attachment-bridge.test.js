const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function fixture(label, accept, throws = false) {
  const file = { name: 'product.png', mimeType: 'image/png', dataUrl: 'data:image/png;base64,YQ==' };
  const events = [];
  class Input {
    constructor() { this.type = 'file'; this.accept = accept; this.multiple = true; }
    click() { throw new Error('native chooser must not open'); }
    set files(files) { this.selected = files; }
    dispatchEvent(event) { events.push(event.type); }
  }
  const nativeClick = Input.prototype.click;
  const input = new Input();
  const menu = {
    getAttribute: () => label, textContent: label,
    getBoundingClientRect: () => ({width: 100, height: 30}),
    click() { if (throws) throw new Error('menu failed'); input.click(); }
  };
  const context = vm.createContext({
    document: {querySelectorAll: () => [menu]},
    HTMLInputElement: Input, Event, Uint8Array, atob,
    File: class { constructor(bytes, name, options) { this.name = name; this.type = options.type; } },
    DataTransfer: class { constructor() { this.files = []; this.items = {add: f => this.files.push(f)}; } }
  });
  const filename = path.join(__dirname, '../src/background/attachment-bridge.js');
  if (fs.existsSync(filename)) vm.runInContext(fs.readFileSync(filename, 'utf8'), context);
  return {context, input, file, events, Input, nativeClick};
}

test('captures the detached input opened by the explicit photo menu', () => {
  const f = fixture('相片和影片', 'image/*,video/mp4');
  assert.equal(typeof f.context.transferWhatsAppAttachment, 'function');
  const result = f.context.transferWhatsAppAttachment([f.file], 'image');
  assert.equal(result.ok, true);
  assert.equal(f.input.selected.length, 1);
  assert.deepEqual(f.events, ['input', 'change']);
  assert.equal(f.Input.prototype.click, f.nativeClick);
});

test('sticker menu is never activated', () => {
  const f = fixture('新貼圖', 'image/*');
  assert.equal(typeof f.context.transferWhatsAppAttachment, 'function');
  assert.equal(f.context.transferWhatsAppAttachment([f.file], 'image').ok, false);
  assert.equal(f.input.selected, undefined);
});

test('restores native picker after a failed menu handler', () => {
  const f = fixture('相片和影片', 'image/*', true);
  assert.equal(typeof f.context.transferWhatsAppAttachment, 'function');
  assert.equal(f.context.transferWhatsAppAttachment([f.file], 'image').ok, false);
  assert.equal(f.Input.prototype.click, f.nativeClick);
});

test('document menu supports a detached unrestricted input', () => {
  const f = fixture('文件', '');
  assert.equal(typeof f.context.transferWhatsAppAttachment, 'function');
  assert.equal(f.context.transferWhatsAppAttachment([f.file], 'file').ok, true);
});

test('native files getter receives the whole image group without a shadow property', () => {
  const f = fixture('相片和影片', 'image/*,video/mp4');
  assert.equal(f.context.transferWhatsAppAttachment([f.file, {...f.file, name: 'second.png'}], 'image').ok, true);
  assert.equal(f.input.selected.length, 2);
  assert.equal(Object.hasOwn(f.input, 'files'), false);
});

test('rejects a changed chat before invoking its upload menu', () => {
  const f = fixture('相片和影片', 'image/*');
  f.context.document.querySelector = () => ({getAttribute: () => 'different chat'});
  assert.equal(f.context.transferWhatsAppAttachment([f.file], 'image', 'original chat').ok, false);
  assert.equal(f.input.selected, undefined);
});

test('restores prototypes when a menu provides no picker', () => {
  const f = fixture('相片和影片', 'image/*');
  f.context.document.querySelectorAll = () => [{getAttribute: () => '相片和影片', getBoundingClientRect: () => ({width:1,height:1}), click() {}}];
  assert.equal(f.context.transferWhatsAppAttachment([f.file], 'image').ok, false);
  assert.equal(f.Input.prototype.click, f.nativeClick);
  assert.equal(Object.hasOwn(f.Input.prototype, 'showPicker'), false);
});
