import assert from 'node:assert/strict'
import test from 'node:test'

import { renderToStaticMarkup } from 'react-dom/server'

import type { CustomGroup } from '../src/customMarkers.ts'
import type { CustomFile } from '../src/customWorkflows.ts'
import { defaultTab, issueOf, withCode } from '../src/ui/workflowTabs.ts'

const file = (errors: string[] = [], warnings: string[] = []): CustomFile => ({ file: 'a.json', markers: {} as CustomFile['markers'], errors, warnings })
const lookup = (by: Partial<Record<CustomGroup, CustomFile[]>>) => (group: CustomGroup) => by[group] ?? []

test('no workflows opens the help tab', () => {
  assert.equal(defaultTab(lookup({})), 'help')
})

test('the first category with a workflow opens first', () => {
  assert.equal(defaultTab(lookup({ video: [file()], audio: [file()] })), 'video')
  assert.equal(defaultTab(lookup({ image: [file()], model: [file()] })), 'image')
})

test('a tab dot shows the worst problem in the category', () => {
  assert.equal(issueOf([]), undefined)
  assert.equal(issueOf([file()]), undefined)
  assert.equal(issueOf([file([], ['typo'])]), 'warning')
  assert.equal(issueOf([file([], ['typo']), file(['broken'])]), 'error')
})

test('the path fills the {0} slot as code', () => {
  assert.equal(renderToStaticMarkup(withCode('Kept in {0} in your folder.', 'comfyart/workflows/')), 'Kept in <code class="ca-wf__path">comfyart/workflows/</code> in your folder.')
  assert.equal(renderToStaticMarkup(withCode('放在 {0} 里。', 'a/<b>/')), '放在 <code class="ca-wf__path">a/&lt;b&gt;/</code> 里。')
  assert.equal(renderToStaticMarkup(withCode('No slot.', 'x')), 'No slot.')
})
