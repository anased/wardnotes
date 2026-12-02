import { fireEvent, render, screen } from '@testing-library/react';
import SelectionToolbar from './SelectionToolbar';
import { colorFor, KIND_COLORS, PICKER_COLORS } from './colors';
import type { TextSelection } from './PdfReader';

const selection = { page: 1, quote: 'Some text.', rects: [], anchor: { x: 300, y: 200 } } as unknown as TextSelection;

function setup(color: 'yellow' | 'blue' = 'yellow') {
  const onHighlight = jest.fn();
  render(<SelectionToolbar selection={selection} color={color} onHighlight={onHighlight} onNote={jest.fn()} onQuestion={jest.fn()} />);
  return onHighlight;
}

describe('SelectionToolbar colours', () => {
  it('highlights in the current colour from the main button', () => {
    const onHighlight = setup('blue');
    fireEvent.click(screen.getByRole('button', { name: 'Highlight' }));
    expect(onHighlight).toHaveBeenCalledWith('blue');
  });

  it('highlights in the picked colour from a swatch', () => {
    const onHighlight = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Highlight in green' }));
    expect(onHighlight).toHaveBeenCalledWith('green');
  });

  it('marks the current colour as pressed', () => {
    setup('blue');
    expect(screen.getByRole('button', { name: 'Highlight in blue' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Highlight in yellow' })).toHaveAttribute('aria-pressed', 'false');
  });
});

describe('colorFor', () => {
  it('uses the picked colour when set, else the kind colour', () => {
    expect(colorFor({ kind: 'highlight', color: 'pink' })).toBe(PICKER_COLORS.pink);
    expect(colorFor({ kind: 'caveat', color: null })).toBe(KIND_COLORS.caveat);
    expect(colorFor({ kind: 'highlight' })).toBe(KIND_COLORS.highlight);
  });
});
