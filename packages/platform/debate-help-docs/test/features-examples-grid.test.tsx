// @vitest-environment jsdom
/**
 * Features examples catalog grid.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children: React.ReactNode
    className?: string
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

import { FeaturesExamplesCatalog } from '../components/fumadocs/layout/features-examples-grid'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('FeaturesExamplesCatalog', () => {
  it('renders grouped feature guide cards', async () => {
    await act(async () => {
      root.render(<FeaturesExamplesCatalog />)
    })
    expect(container.textContent).toContain('Feature guides')
    expect(container.textContent).toContain('Product')
    expect(container.textContent).toContain('Collaboration')
    expect(container.textContent).toContain('Plugin Tools & Apps Marketplace')
    expect(container.querySelector('a[href="/docs/features/plugin-tools"]')).toBeTruthy()
  })

  it('does not render a Related guides section', async () => {
    await act(async () => {
      root.render(<FeaturesExamplesCatalog />)
    })
    expect(container.textContent).not.toContain('Related guides')
    expect(container.textContent).not.toContain('More Help Guide pages in the same workflows.')
  })
})
