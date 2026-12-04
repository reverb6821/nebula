import { expect, test } from '@playwright/test'
import { resetBrowserState } from './helpers'

test.beforeEach(async ({ page }) => {
  await resetBrowserState(page)
})

test('reaches every primary route from the sidebar', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/#\/overview$/)

  const sidebar = page.getByRole('navigation', { name: 'Main' })
  const routes = [
    { link: 'Processes', url: /\/#\/processes$/, title: 'Processes' },
    { link: 'Services', url: /\/#\/services$/, title: 'Services' },
    { link: 'Containers', url: /\/#\/containers$/, title: 'Containers' },
    { link: 'Alerts', url: /\/#\/alerts$/, title: 'Alerts' },
    { link: 'Preferences', url: /\/#\/preferences$/, title: 'Preferences' },
    { link: 'Overview', url: /\/#\/overview$/, title: 'Overview' },
  ]

  for (const route of routes) {
    const link = sidebar.getByRole('link', { name: route.link })
    await link.click()
    await expect(page).toHaveURL(route.url)
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { level: 1, name: route.title })).toBeVisible()
  }

  // Containers mostra le tab Containers / Images accanto al titolo.
  await sidebar.getByRole('link', { name: 'Containers' }).click()
  await expect(page.getByRole('tab', { name: 'Containers' })).toBeVisible()
})

test('opens Privacy & security from Preferences and keeps Preferences active', async ({ page }) => {
  await page.goto('/#/preferences')
  await page.getByRole('link', { name: /Privacy & security/ }).click()
  await expect(page).toHaveURL(/\/#\/preferences\/privacy$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy & security' })).toBeVisible()
  const sidebar = page.getByRole('navigation', { name: 'Main' })
  await expect(sidebar.getByRole('link', { name: 'Preferences' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'Back to Preferences' }).click()
  await expect(page).toHaveURL(/\/#\/preferences$/)
})

test('opens the global search with Ctrl K', async ({ page }) => {
  await page.goto('/#/overview')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Global search' })).toBeVisible()
  await page.getByPlaceholder('Type a name, PID or unit…').fill('Alerts')
  await page.getByRole('option', { name: 'Alerts' }).click()
  await expect(page).toHaveURL(/\/#\/alerts$/)
})

test('redirects the legacy routes to the renamed pages', async ({ page }) => {
  for (const [legacy, current] of [
    ['/#/daemons', /\/#\/services$/],
    ['/#/process', /\/#\/processes$/],
    ['/#/settings', /\/#\/preferences$/],
    ['/#/docker', /\/#\/containers$/],
  ] as const) {
    await page.goto(legacy)
    await expect(page).toHaveURL(current)
  }
})
