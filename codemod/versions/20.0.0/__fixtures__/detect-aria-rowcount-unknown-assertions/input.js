expect(hot.rootElement.getAttribute('aria-rowcount')).toBe('-1');
expect(hot.rootElement.getAttribute("aria-rowcount")).not.toEqual('-1');
expect(hot.rootElement.ariaRowCount).toBe('-1');
await expect(page.locator('.handsontable')).toHaveAttribute('aria-rowcount', '-1');
