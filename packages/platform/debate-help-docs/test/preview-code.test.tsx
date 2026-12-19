// @vitest-environment jsdom
/**
 * Preview | Code chrome for Features docs examples.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { PreviewCode } from '../components/guides/preview-code'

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

describe('PreviewCode', () => {
  it('starts on Preview and switches to Code', async () => {
    await act(async () => {
      root.render(
        <PreviewCode title="Card search" language="bash" code="curl example.com">
          <p>Preview body</p>
        </PreviewCode>,
      )
    })

    expect(container.querySelector('[data-preview-code]')).toBeTruthy()
    expect(container.textContent).toContain('Card search')
    expect(container.textContent).toContain('Preview body')
    expect(container.textContent).not.toContain('curl example.com')

    await act(async () => {
      const codeTab = [...container.querySelectorAll('[role="tab"]')].find(
        (el) => el.textContent === 'Code',
      ) as HTMLButtonElement
      codeTab.click()
    })

    expect(container.textContent).toContain('curl example.com')
    expect(container.textContent).not.toContain('Preview body')
  })

  it('copies the code from the Copy button', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    await act(async () => {
      root.render(
        <PreviewCode code="console.log(1)">
          <span>hi</span>
        </PreviewCode>,
      )
    })

    await act(async () => {
      const copy = [...container.querySelectorAll('button')].find((el) =>
        el.textContent?.includes('Copy'),
      ) as HTMLButtonElement
      copy.click()
    })

    expect(writeText).toHaveBeenCalledWith('console.log(1)')
  })
})
