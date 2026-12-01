import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeroVideo } from '../js/hero.js';

function setup({ reduced = false, saveData = false, rejected = false } = {}) {
  function element() {
    const listeners = new Map();
    const classes = new Set();
    return {
      addEventListener(type, fn) { listeners.set(type, fn); },
      fire(type) { listeners.get(type)?.(); },
      setAttribute() {},
      classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
    };
  }
  const video = Object.assign(element(), {
    paused: true, loads: 0, plays: 0,
    load() { this.loads++; },
    play() { this.plays++; if (rejected) return Promise.reject(new Error('Autoplay blocked')); this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
  });
  const source = Object.assign(element(), { dataset: { src: 'videos/process.mp4' } });
  const button = element();
  const hero = element();
  const reducedMotion = { matches: reduced };
  const controller = createHeroVideo({ video, source, button, hero, reducedMotion, saveData });
  return { video, source, button, hero, controller, reducedMotion };
}

test('video source is deferred until start and loaded only once', async () => {
  const s = setup();
  s.controller.visibility(true);
  assert.equal(s.source.src, undefined);
  assert.equal(s.video.plays, 0);
  s.controller.start(); await Promise.resolve();
  assert.equal(s.source.src, 'videos/process.mp4');
  assert.equal(s.video.loads, 1);
  s.video.fire('playing');
  assert.equal(s.hero.classList.contains('is-playing'), true);
  s.controller.visibility(false);
  assert.equal(s.video.paused, true);
  s.controller.visibility(true); await Promise.resolve();
  assert.equal(s.video.loads, 1);
  assert.equal(s.video.paused, false);
});

test('manual pause survives leaving and returning to Hero', async () => {
  const s = setup(); s.controller.start(); await Promise.resolve();
  s.button.fire('click');
  s.controller.visibility(false); s.controller.visibility(true);
  assert.equal(s.video.paused, true);
  assert.equal(s.video.plays, 1);
  s.button.fire('click'); await Promise.resolve();
  assert.equal(s.video.paused, false);
});

for (const option of ['reduced', 'saveData']) {
  test(`${option} skips automatic video but permits deliberate playback`, async () => {
    const s = setup({ [option]: true }); s.controller.start();
    assert.equal(s.source.src, undefined);
    s.button.fire('click'); await Promise.resolve();
    assert.equal(s.video.paused, false);
    s.reducedMotion.matches = true; s.controller.reduce();
    assert.equal(s.video.paused, true);
  });
}

test('autoplay rejection preserves poster and manual retry control', async () => {
  const s = setup({ rejected: true }); s.controller.start();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(s.hero.classList.contains('is-playing'), false);
  assert.equal(s.button.textContent, 'Включить видео');
  assert.notEqual(s.button.disabled, true);
});

test('media errors restore poster and disable unavailable playback', async () => {
  const s = setup(); s.controller.start(); await Promise.resolve();
  s.video.fire('playing'); s.source.fire('error');
  assert.equal(s.video.paused, true);
  assert.equal(s.hero.classList.contains('is-playing'), false);
  assert.equal(s.button.disabled, true);
  assert.equal(s.button.textContent, 'Видео недоступно');
});

test('empty deferred source errors cannot disable playback before loading', async () => {
  const s = setup(); s.source.fire('error'); s.video.fire('error');
  assert.notEqual(s.button.disabled, true);
  s.controller.start(); await Promise.resolve();
  assert.equal(s.video.plays, 1);
  s.video.fire('playing');
  assert.equal(s.hero.classList.contains('is-playing'), true);
});

test('pending playback cannot restart after leaving or disposing', async () => {
  const s = setup(); s.controller.start(); s.controller.visibility(false);
  await Promise.resolve(); assert.equal(s.video.paused, true);
  s.controller.dispose(); s.controller.visibility(true);
  await Promise.resolve(); assert.equal(s.video.plays, 1);
});
