import axe from 'axe-core';

/**
 * Runs the axe accessibility rules on what was rendered and fails with a readable list. Colour contrast is left out because jsdom has no
 * layout or real colours; the theme's contrast is checked separately in theme-contrast.test.ts.
 */
export async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } });
  const lines = result.violations.map((violation) => `${violation.id}: ${violation.help}\n${violation.nodes.slice(0, 3).map((node) => `   ${node.html.slice(0, 140)}`).join('\n')}`);
  if (lines.length > 0) throw new Error(`Accessibility problems found:\n${lines.join('\n')}`);
}
