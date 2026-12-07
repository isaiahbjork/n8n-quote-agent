// The exported workflows are generated from src/. These tests make sure the
// committed JSON is current, holds no credentials, and every Code node compiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { outputs } from '../scripts/build-workflows.mjs';

const files = Object.keys(outputs);

test('workflows/ matches what the build script generates', () => {
  for (const f of files) assert.equal(fs.readFileSync(new URL(`../workflows/${f}`, import.meta.url), 'utf8'), JSON.stringify(outputs[f], null, 2) + '\n', `${f} is stale`);
});

test('no credentials or secrets in the exports or the recordings', () => {
  for (const f of files) {
    const text = fs.readFileSync(new URL(`../workflows/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /"credentials"/);
    assert.doesNotMatch(text, /sk-ant|x-api-key": "sk/);
  }
  const dir = new URL('../recordings/', import.meta.url);
  for (const f of fs.readdirSync(dir)) assert.doesNotMatch(fs.readFileSync(new URL(f, dir), 'utf8'), /sk-ant/);
});

test('every Code node compiles, with no import or export left in it', () => {
  for (const wf of Object.values(outputs)) {
    for (const node of wf.nodes.filter((n) => n.type === 'n8n-nodes-base.code')) {
      const src = node.parameters.jsCode;
      assert.doesNotMatch(src, /^\s*(import|export) /m, `${wf.name} / ${node.name}`);
      assert.doesNotThrow(() => new vm.Script(`(async function () {\n${src}\n})`), `${wf.name} / ${node.name}`);
    }
  }
});

test('every connection points at a node that exists', () => {
  for (const wf of Object.values(outputs)) {
    const names = new Set(wf.nodes.map((n) => n.name));
    for (const [from, { main }] of Object.entries(wf.connections)) {
      assert.ok(names.has(from), from);
      for (const out of main) for (const c of out) assert.ok(names.has(c.node), `${from} -> ${c.node}`);
    }
  }
});
