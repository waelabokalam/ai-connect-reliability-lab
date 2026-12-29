import { test, expect } from '@playwright/test'
test('inspect offline example, interrupt, replay and hold', async ({ page }, info) => {
  const errors: string[] = [],
    external: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (req) => {
    if (!req.url().startsWith('http://127.0.0.1:4173/')) external.push(new URL(req.url()).origin)
  })
  await page.goto('/#lab')
  await expect(page.getByText('Line 1 arithmetic mismatch')).toBeVisible()
  await expect(page.locator('.metrics .success')).toHaveCount(3)
  await page.screenshot({ path: info.outputPath('desktop.png'), fullPage: true })
  await page.getByText('validate_invoice · result', { exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('ERR_LINE_TOTAL_MISMATCH')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Run comparison' }).click()
  await expect(page.locator('.trace')).toContainText('2 executions')
  await page.getByRole('button', { name: 'Interrupt stream' }).click()
  await page.getByRole('button', { name: 'Replay recovery' }).click()
  await expect(page.locator('.metrics .success')).toHaveCount(3, { timeout: 12000 })
  await expect(page.locator('.trace')).toContainText('2 executions · 2 cache hits')
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await page.getByText('Request correction').click()
  await expect(page.getByText('Correction requested')).toBeVisible()
  await page.getByRole('button', { name: 'Inspect Batched' }).click()
  await expect(page.getByRole('dialog')).toContainText('read_invoice + validate_invoice')
  await page.keyboard.press('Escape')
  await expect(page.getByText('A leading digit may be missing')).toBeVisible()
  await expect(page.locator('.finding')).toContainText('45,600 ÷ 3,800 = 12')
  expect(errors).toEqual([])
  expect(external).toEqual([])
})
test('mobile layout, failure control and wallet separation', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/#lab')
  await expect(page.getByText('Line 1 arithmetic mismatch')).toBeVisible()
  await page.screenshot({ path: info.outputPath('mobile.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByLabel('Failure').selectOption('Disconnect')
  await page.getByRole('button', { name: 'Run comparison' }).click()
  await page.getByText('Replay recovery').click()
  await expect(page.locator('.metrics .success')).toHaveCount(3, { timeout: 12000 })
  await page.getByRole('button', { name: 'Live wallet' }).click()
  await expect(page.getByText('Run via wallet')).toBeDisabled()
  await expect(page.locator('.metrics .success')).toHaveCount(0)
  await page.getByRole('button', { name: 'Offline' }).click()
  await expect(page.locator('.metrics .success')).toHaveCount(3)
})
test('AI Connect wallet protocol with an isolated test double and no network', async ({ page }) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith('http://127.0.0.1:4173/') ? route.continue() : route.abort(),
  )
  await page.addInitScript(() => {
    const calls: string[] = []
    Object.assign(window, {
      calls,
      aiwallet: {
        isAIWallet: true,
        onLink: () => () => {},
        request: async (
          method: string,
          params: { messages: { role: string; content: string }[] },
          emit: (event: object) => void,
        ) => {
          calls.push(method)
          if (method === 'status') return { connected: false }
          if (method === 'connect')
            return { connected: true, providerName: 'Claude', model: 'test' }
          if (method !== 'chat') throw Error('Unexpected request')
          const results = params.messages.filter((m) => m.role === 'tool')
          if (
            results.some(
              (m) => !m.content.startsWith('<tool-result-') || m.content.includes('ground_truth'),
            )
          )
            throw Error('Unsafe payload')
          emit({ kind: 'start', providerName: 'Claude', model: 'test' })
          const n = results.length
          if (n < 2)
            return {
              model: 'test',
              finishReason: 'toolCalls',
              message: {
                role: 'assistant',
                content: '',
                toolCalls: [
                  {
                    name: n ? 'validate_invoice' : 'read_invoice',
                    id: 't' + n,
                    arguments: { scope: 'current' },
                  },
                ],
              },
            }
          const content = JSON.stringify({
            path: 'lines[0].line_total',
            sourceRow: 3,
            hypothesis: 'missing_leading_digit',
            candidate: '12',
            disposition: 'NEEDS_REVIEW',
            codes: ['ERR_LINE_TOTAL_MISMATCH'],
          })
          emit({ kind: 'text', delta: content })
          return { model: 'test', finishReason: 'stop', message: { role: 'assistant', content } }
        },
      },
    })
  })
  await page.goto('/#lab')
  await expect(page.locator('.metrics .success')).toHaveCount(3)
  const calls = () => page.evaluate(() => (window as unknown as { calls: string[] }).calls)
  expect(await calls()).toEqual([])
  await page.getByText('Live wallet', { exact: true }).click()
  await page.getByText('Connect wallet').click()
  await expect(page.getByText('Run via wallet')).toBeEnabled()
  page.once('dialog', (d) => d.dismiss())
  await page.getByText('Run via wallet').click()
  expect(await calls()).not.toContain('chat')
  page.once('dialog', (d) => d.accept())
  await page.getByText('Run via wallet').click()
  await expect(page.locator('.metrics .success')).toHaveCount(1)
  await expect(page.locator('.metrics tr').filter({ hasText: 'Claude' })).toContainText('Complete')
  await page.getByRole('button', { name: 'Recorded replay' }).click()
  const download = page.waitForEvent('download')
  await page.getByText('Save summary').click()
  const saved = await (await download).path()
  await page.getByLabel('Open recording').setInputFiles(saved)
  await expect(page.getByRole('dialog')).toContainText('Imported · unverified')
  await page.getByText('Replay turns').click()
  await expect(page.getByRole('dialog')).toContainText('A leading digit may be missing')
  await page.getByLabel('Open recording').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  })
  await expect(page.getByRole('alert')).toContainText('Cannot replay')
  expect((await calls()).filter((c) => c === 'chat')).toHaveLength(3)
})
test('holdout evaluation loads a clean English fixture', async ({ page }) => {
  await page.goto('/#lab')
  await page.getByRole('button', { name: 'Invoice evaluation', exact: true }).click()
  await page.getByRole('button', { name: 'Holdout', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('20 of 20')
  await page.getByRole('dialog').getByText('holdout-02-en-clean').click()
  await page.getByText('Run comparison').click()
  await expect(page.locator('.state')).toHaveText('Checks passed', { timeout: 10000 })
  await expect(page.locator('.evidence')).toContainText('All deterministic checks passed')
})
test('lost response retains the same operation across recovery', async ({ page }, info) => {
  await page.goto('/#lab')
  await page.getByLabel('Failure').selectOption('Lost response')
  await page.getByText('Run comparison').click()
  await expect(page.getByText('Replay recovery')).toBeVisible({ timeout: 8000 })
  await expect(page.locator('.receiptStatus')).toContainText('delivery failed')
  await expect(page.locator('.state')).toHaveText('Interrupted')
  await expect(page.locator('.finding')).toHaveCount(0)
  await page.getByText('Replay recovery').click()
  await expect(page.locator('.metrics .success')).toHaveCount(3, { timeout: 12000 })
  await page.getByRole('button', { name: 'Diagnostics', exact: true }).click()
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText('RESULT_LOST')
  await expect(modal).toContainText('0 executions · 2 cache hits')
  const ids = await modal.locator('.receipt code').allTextContents()
  expect(ids).toHaveLength(2)
  expect(ids[0]).toBe(ids[1])
  await page.screenshot({ path: info.outputPath('diagnostics.png') })
})
test('inspect guard mistakes separately from the downstream decision', async ({ page }, info) => {
  await page.goto('/#lab')
  await page.getByRole('button', { name: 'Guard evaluation' }).click()
  await expect(page.locator('.probe')).toHaveCount(4)
  await expect(page.getByRole('dialog')).toContainText('88.5%')
  await page.screenshot({ path: info.outputPath('guards.png') })
  await page.getByText('Show detector mistakes only').click()
  await expect(page.locator('.probe')).toHaveCount(52)
  await page.getByRole('button', { name: 'Colloquial' }).click()
  await expect(page.locator('.probe')).toHaveCount(10)
})
